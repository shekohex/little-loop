/**
 * What a paired phone may ask of this device. Every route is the Local backend's
 * own method (`backend/local/`), so the rules (publish, hide, delete with
 * confirmation, order mismatch) are the same ones the screens here follow, and
 * the answers are the same `@littleloop/shared` shapes the server's API gives.
 * Refusals keep their status and body, so the phone's `ApiError`s are the same too.
 */
import type {
  AlbumInput,
  ChildFeed,
  ChildProfile,
  ContentLanguage,
  VideoDetails,
} from "@littleloop/shared";
import { fingerprintsMax } from "@littleloop/shared";
import { type LanHello, type LanUploadStart, lanApiVersion } from "@littleloop/shared/lan";
import type { MotionSettings } from "@littleloop/shared/sprites";
import { ApiError } from "../../backend/errors.ts";
import { household, session, settings } from "../../backend/local/household.ts";
import { knownFingerprints, library } from "../../backend/local/library.ts";
import { resolve } from "../../backend/local/storage.ts";
import { entitlement } from "../../entitlement/entitlement.ts";
import { deviceViewing } from "../../viewing/allowance.ts";
import { type ForwardedRequest, lanLink } from "../link.native.ts";
import { lanUploads } from "./uploads.native.ts";

interface Answer {
  readonly status: number;
  readonly body?: unknown;
  readonly file?: string | null;
  readonly headers?: Record<string, string>;
}

type Handler = (call: {
  params: string[];
  body: unknown;
  request: ForwardedRequest;
  householdId: string;
  query: URLSearchParams;
}) => Promise<Answer> | Answer;

let deviceName = "";
/** What this device calls itself to a phone: set by the host when it starts. */
export const setDeviceName = (name: string) => {
  deviceName = name;
};

const ok = (body?: unknown): Answer => ({ status: 200, body });
const none = (): Answer => ({ status: 204 });

const decodeBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

const mimeOf = (path: string) => {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return (
    (
      {
        mp4: "video/mp4",
        m4v: "video/mp4",
        mov: "video/quicktime",
        webm: "video/webm",
        mkv: "video/x-matroska",
        "3gp": "video/3gpp",
        jpg: "image/jpeg",
      } as Record<string, string>
    )[ext] ?? "application/octet-stream"
  );
};

const feedPaths = (feed: ChildFeed): ChildFeed => {
  const video = <T extends { mediaUrl: string; thumbnailUrl: string }>(item: T): T => ({
    ...item,
    mediaUrl: item.mediaUrl.replace("/local/videos/", "/v1/media/videos/"),
    thumbnailUrl: item.thumbnailUrl.replace("/local/thumbnails/", "/v1/media/thumbnails/"),
  });
  return {
    ...feed,
    allVideos: feed.allVideos.map(video),
    albums: feed.albums.map((album) => ({ ...album, videos: album.videos.map(video) })),
  };
};

const routes: ReadonlyArray<readonly [string, RegExp, Handler]> = [
  [
    "GET",
    /^\/v1\/hello$/,
    async ({ householdId }) => {
      const info = lanLink.serviceInfo();
      const me = await session.me();
      const hello: LanHello = {
        apiVersion: lanApiVersion,
        deviceId: info?.deviceId ?? "",
        deviceName,
        householdId: me?.householdId ?? householdId ?? null,
        childSetupDone: me?.householdId
          ? (await household.get(me.householdId)).childSetupDone
          : false,
        unlocked: entitlement.unlocked(),
      };
      return ok(hello);
    },
  ],
  [
    // A paired phone that bought the unlock says so (or that it was taken back). The
    // device keeps only that yes or no: it is how a child device learns it is unlocked.
    "PUT",
    /^\/v1\/entitlement$/,
    ({ body }) => {
      entitlement.setTold((body as { unlocked?: unknown } | undefined)?.unlocked === true);
      return none();
    },
  ],
  ["GET", /^\/v1\/household$/, async ({ householdId }) => ok(await household.get(householdId))],
  [
    "PUT",
    /^\/v1\/household\/child$/,
    async ({ householdId, body }) =>
      ok(
        await household.saveChild(householdId, (body as { profile: ChildProfile | null }).profile),
      ),
  ],
  ["GET", /^\/v1\/overview$/, async ({ householdId }) => ok(await household.overview(householdId))],

  // Several children (an addition to version 1: a phone that predates it never asks).
  ["GET", /^\/v1\/children$/, async ({ householdId }) => ok(await household.children(householdId))],
  [
    "POST",
    /^\/v1\/children$/,
    async ({ householdId, body }) =>
      ok(await household.addChild(householdId, body as ChildProfile)),
  ],
  [
    "PUT",
    /^\/v1\/children\/([^/]+)$/,
    async ({ householdId, params, body }) =>
      ok(await household.updateChild(householdId, params[0] ?? "", body as ChildProfile)),
  ],
  [
    "DELETE",
    /^\/v1\/children\/([^/]+)$/,
    async ({ householdId, params }) => {
      await household.removeChild(householdId, params[0] ?? "");
      return none();
    },
  ],
  [
    "GET",
    /^\/v1\/audience$/,
    async ({ householdId }) => ok(await library.albumAudience(householdId)),
  ],
  [
    "PUT",
    /^\/v1\/albums\/([^/]+)\/audience$/,
    async ({ householdId, params, body }) => {
      await library.setAlbumAudience(
        householdId,
        params[0] ?? "",
        (body as { childIds: string[] }).childIds,
      );
      return none();
    },
  ],

  ["GET", /^\/v1\/videos$/, async ({ householdId }) => ok(await library.videos(householdId))],
  [
    "GET",
    /^\/v1\/videos\/([^/]+)$/,
    async ({ householdId, params }) => ok(await library.video(householdId, params[0] ?? "")),
  ],
  [
    "PATCH",
    /^\/v1\/videos\/([^/]+)$/,
    async ({ householdId, params, body }) =>
      ok(await library.updateVideo(householdId, params[0] ?? "", body as VideoDetails)),
  ],
  [
    "POST",
    /^\/v1\/videos\/([^/]+)\/publish$/,
    async ({ householdId, params, body }) =>
      ok(
        await library.publish(
          householdId,
          params[0] ?? "",
          body as { albumKeys: ReadonlyArray<string>; contentLanguage: ContentLanguage },
        ),
      ),
  ],
  [
    "POST",
    /^\/v1\/videos\/([^/]+)\/unpublish$/,
    async ({ householdId, params }) => ok(await library.unpublish(householdId, params[0] ?? "")),
  ],
  [
    "POST",
    /^\/v1\/videos\/([^/]+)\/hide$/,
    async ({ householdId, params }) => ok(await library.hide(householdId, params[0] ?? "")),
  ],
  [
    "DELETE",
    /^\/v1\/videos\/([^/]+)$/,
    async ({ householdId, params, query }) => {
      await library.deleteVideo(householdId, params[0] ?? "", query.get("confirm") === "permanent");
      return none();
    },
  ],
  [
    "PUT",
    /^\/v1\/videos\/([^/]+)\/thumbnail$/,
    async ({ householdId, params, request }) =>
      ok(
        await library.setThumbnail(
          householdId,
          params[0] ?? "",
          decodeBase64(request.bodyBase64 ?? ""),
        ),
      ),
  ],
  [
    "DELETE",
    /^\/v1\/videos\/([^/]+)\/thumbnail$/,
    async ({ householdId, params }) =>
      ok(await library.resetThumbnail(householdId, params[0] ?? "")),
  ],

  ["GET", /^\/v1\/albums$/, async ({ householdId }) => ok(await library.albums(householdId))],
  [
    "GET",
    /^\/v1\/albums\/([^/]+)$/,
    async ({ householdId, params }) => ok(await library.album(householdId, params[0] ?? "")),
  ],
  [
    "POST",
    /^\/v1\/albums$/,
    async ({ householdId, body }) => {
      const input = body as AlbumInput & { key?: string };
      return ok(await library.createAlbum(householdId, input, input.key));
    },
  ],
  [
    "PUT",
    /^\/v1\/albums\/([^/]+)$/,
    async ({ householdId, params, body }) =>
      ok(await library.updateAlbum(householdId, params[0] ?? "", body as AlbumInput)),
  ],
  [
    "DELETE",
    /^\/v1\/albums\/([^/]+)$/,
    async ({ householdId, params }) => {
      await library.deleteAlbum(householdId, params[0] ?? "");
      return none();
    },
  ],
  [
    "PUT",
    /^\/v1\/albums\/([^/]+)\/order$/,
    async ({ householdId, params, body }) =>
      ok(
        await library.reorderAlbum(
          householdId,
          params[0] ?? "",
          (body as { videoIds: string[] }).videoIds,
        ),
      ),
  ],
  [
    "DELETE",
    /^\/v1\/albums\/([^/]+)\/videos\/([^/]+)$/,
    async ({ householdId, params }) =>
      ok(await library.removeFromAlbum(householdId, params[0] ?? "", params[1] ?? "")),
  ],
  [
    "GET",
    /^\/v1\/child-feed$/,
    async ({ query }) => ok(feedPaths(await library.childFeed(query.get("child")))),
  ],

  [
    "GET",
    /^\/v1\/settings\/motion$/,
    async ({ householdId }) => ok(await settings.motion(householdId)),
  ],
  [
    "PUT",
    /^\/v1\/settings\/motion$/,
    async ({ householdId, body }) =>
      ok(await settings.saveMotion(householdId, body as MotionSettings)),
  ],
  [
    "GET",
    /^\/v1\/settings\/viewing$/,
    async ({ householdId, query }) =>
      ok(await deviceViewing.viewing(householdId, query.get("child"))),
  ],
  [
    "PUT",
    /^\/v1\/settings\/viewing$/,
    async ({ householdId, body }) => {
      const { limitMinutes, childId } = body as {
        limitMinutes: number | null;
        childId?: string | null;
      };
      return ok(await deviceViewing.startViewing(householdId, limitMinutes, childId));
    },
  ],
  [
    "GET",
    /^\/v1\/settings\/video-end$/,
    async ({ householdId, query }) =>
      ok(await deviceViewing.videoEnd(householdId, query.get("child"))),
  ],
  [
    "PUT",
    /^\/v1\/settings\/video-end$/,
    async ({ householdId, body }) => {
      const { value, childId } = body as { value: unknown; childId?: string | null };
      const choice = value === "again" ? "again" : "next";
      return ok(await deviceViewing.saveVideoEnd(householdId, choice, childId));
    },
  ],

  [
    "POST",
    /^\/v1\/videos\/known$/,
    ({ body }) => {
      const { fingerprints } = body as { fingerprints?: unknown };
      const asked = Array.isArray(fingerprints) ? fingerprints.slice(0, fingerprintsMax) : [];
      return ok(knownFingerprints(asked.filter((one) => typeof one === "string")));
    },
  ],
  ["POST", /^\/v1\/uploads$/, ({ body }) => ok(lanUploads.start(body as LanUploadStart))],
  ["GET", /^\/v1\/uploads\/([^/]+)$/, ({ params }) => ok(lanUploads.get(params[0] ?? ""))],
  [
    "POST",
    /^\/v1\/uploads\/([^/]+)\/complete$/,
    async ({ params }) => ok(await lanUploads.complete(params[0] ?? "")),
  ],
  [
    "DELETE",
    /^\/v1\/uploads\/([^/]+)$/,
    ({ params }) => {
      lanUploads.cancel(params[0] ?? "");
      return none();
    },
  ],

  [
    "GET",
    /^\/v1\/media\/videos\/([^/]+)$/,
    ({ params }) => {
      const file = resolve(`/local/videos/${params[0] ?? ""}`);
      return {
        status: 200,
        file,
        headers: { "Content-Type": mimeOf(file ?? "") },
      };
    },
  ],
  [
    "GET",
    /^\/v1\/media\/thumbnails\/([^/]+)\/(\d+)$/,
    ({ params }) => ({
      status: 200,
      file: resolve(`/local/thumbnails/${params[0] ?? ""}/${params[1] ?? ""}`),
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=31536000, immutable",
      },
    }),
  ],
];

const jsonHeaders = { "Content-Type": "application/json; charset=utf-8" };

const send = (id: string, answer: Answer) => {
  if (answer.file !== undefined) {
    lanLink.respond(id, answer.status, answer.headers ?? null, null, answer.file);
    return;
  }
  lanLink.respond(
    id,
    answer.status,
    answer.headers ?? jsonHeaders,
    answer.body === undefined ? "" : JSON.stringify(answer.body),
    null,
  );
};

/** Answers one request from a paired phone. Never throws: a bug is a 500, not a hung connection. */
export const handleRequest = async (request: ForwardedRequest) => {
  try {
    const route = routes.find(
      ([method, pattern]) => method === request.method && pattern.test(request.path),
    );
    if (!route) {
      send(request.id, { status: 404, body: { reason: "not-found" } });
      return;
    }
    const match = route[1].exec(request.path);
    const me = await session.me();
    const answer = await route[2]({
      params: (match?.slice(1) ?? []).map((part) => decodeURIComponent(part)),
      body: request.bodyText ? (JSON.parse(request.bodyText) as unknown) : undefined,
      request,
      householdId: me?.householdId ?? "",
      query: new URLSearchParams(request.query),
    });
    send(request.id, answer);
  } catch (error) {
    if (error instanceof ApiError) {
      send(request.id, { status: error.status, body: error.refusal });
    } else if (error instanceof SyntaxError) {
      send(request.id, { status: 400, body: { reason: "bad-request" } });
    } else {
      send(request.id, { status: 500, body: { reason: "internal" } });
    }
  }
};

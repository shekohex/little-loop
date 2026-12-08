/**
 * The dashboard requests that are outside the API contract: the bytes of a
 * video under review, setting a secret, and a sprite pack's zip. All start with
 * the same check the contract's middleware makes.
 */
import {
  cookieSites,
  Forbidden,
  type Member,
  spriteLimits,
  Unauthorized,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import {
  type ImporterSettingsStore,
  isCookieHeader,
  isProxyAddress,
} from "../importing/settings.ts";
import type { Auth, MediaBackend } from "../media/backend.ts";
import { makeSendMedia } from "../media/serve.ts";
import type { Sprites } from "../sprites/packs.ts";

export interface AdminRouteBackend {
  readonly member: Effect.Effect<Member | null, never, HttpServerRequest.HttpServerRequest>;
  readonly auth: Auth;
  readonly media: MediaBackend;
  readonly settings: ImporterSettingsStore;
  readonly sprites: Sprites;
}

const empty = (status: number, headers: Record<string, string> = {}) =>
  HttpServerResponse.empty({ status, headers: { "Cache-Control": "no-store", ...headers } });

const media = /^\/api\/admin\/households\/([\w-]+)\/videos\/([\w-]+)\/(media|thumbnail)$/;
const cookies = /^\/api\/admin\/importer\/cookies\/([a-z]+)$/;
const proxy = "/api/admin/importer/proxy";

export const makeAdminRoutes = (backend: AdminRouteBackend) => {
  const send = makeSendMedia(backend.media);

  /** The administrator, or the refusal to answer with. */
  const admin = Effect.gen(function* () {
    const caller = yield* backend.member;
    if (!caller) return HttpServerResponse.jsonUnsafe(new Unauthorized(), { status: 401 });
    if (!caller.isServerAdmin) {
      return HttpServerResponse.jsonUnsafe(new Forbidden(), { status: 403 });
    }
    return caller;
  });
  const isMember = (value: Member | HttpServerResponse.HttpServerResponse): value is Member =>
    "email" in value;

  /** Watching is recorded; the pictures in a list are not. */
  const review = (householdId: string, videoId: string, thumbnail: boolean) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const caller = yield* admin;
      if (!isMember(caller)) return caller;
      if (request.method !== "GET" && request.method !== "HEAD") {
        return empty(405, { Allow: "GET, HEAD" });
      }
      const households = yield* backend.auth.households();
      if (!households.some((household) => household.id === householdId)) return empty(404);
      const video = yield* backend.media.library(householdId).playable(videoId);
      if (!video) return empty(404);
      if (!thumbnail) {
        yield* backend.auth.auditHourly(
          caller.email,
          "review_video",
          videoId,
          `household ${householdId}`,
        );
      }
      return yield* send(householdId, videoId, thumbnail, video);
    });

  /**
   * The value is read, checked and sealed here and goes nowhere else: no error
   * quotes it and nothing logs it.
   */
  const setSecret = (
    check: (value: string) => boolean,
    save: (value: string, actor: string) => Effect.Effect<unknown>,
    action: string,
    target: string,
  ) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const caller = yield* admin;
      if (!isMember(caller)) return caller;
      const value = yield* request.json.pipe(
        Effect.map((body) => (body as { value?: unknown } | null)?.value),
        Effect.orElseSucceed(() => undefined),
      );
      const trimmed = typeof value === "string" ? value.trim() : "";
      if (!check(trimmed)) {
        return HttpServerResponse.jsonUnsafe({ reason: "invalid" }, { status: 422 });
      }
      yield* save(trimmed, caller.email);
      yield* backend.auth.audit(caller.email, action, target, null);
      return HttpServerResponse.jsonUnsafe(yield* backend.settings.status(), {
        headers: { "Cache-Control": "no-store" },
      });
    });

  /** The zip is checked by the media processor before anything of it is kept. */
  const uploadPack = Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const caller = yield* admin;
    if (!isMember(caller)) return caller;
    const no = (status: number, reason: string, detail: string) =>
      HttpServerResponse.jsonUnsafe(
        { reason, detail },
        { status, headers: { "Cache-Control": "no-store" } },
      );
    const length = Number(request.headers["content-length"] ?? Number.NaN);
    if (!(length <= spriteLimits.packBytes)) return no(413, "too-large", `${length} bytes`);
    const bytes = yield* Effect.promise(
      async () => new Uint8Array(await (request.source as Request).arrayBuffer()),
    );
    const outcome = yield* backend.sprites.upload(bytes, caller.email);
    if (!outcome.ok) {
      const status =
        outcome.reason === "too-large"
          ? 413
          : outcome.reason === "version-exists"
            ? 409
            : outcome.reason === "processor"
              ? 503
              : 422;
      return no(status, outcome.reason, outcome.detail);
    }
    yield* backend.auth.audit(
      caller.email,
      "upload_sprite_pack",
      `${outcome.id}@${outcome.version}`,
      null,
    );
    return HttpServerResponse.jsonUnsafe(
      { id: outcome.id, version: outcome.version },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  });

  /** `null` when the request is not one of these. */
  return (url: URL) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const [, householdId, videoId, part] = media.exec(url.pathname) ?? [];
      if (householdId && videoId) return yield* review(householdId, videoId, part === "thumbnail");
      if (url.pathname === "/api/admin/sprites" && request.method === "POST") {
        return yield* uploadPack;
      }
      if (request.method !== "PUT") return null;
      if (url.pathname === proxy) {
        return yield* setSecret(isProxyAddress, backend.settings.setProxy, "set_proxy", "proxy");
      }
      const site = cookieSites.find((known) => known === cookies.exec(url.pathname)?.[1]);
      if (!site) return null;
      return yield* setSecret(
        isCookieHeader,
        (value, actor) => backend.settings.setCookies(site, value, actor),
        "set_cookies",
        site,
      );
    });
};

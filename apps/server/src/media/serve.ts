/**
 * The only way private media leaves the server: who is asking, then a lookup in
 * their own household, then the bytes. Parents use their session. Under
 * `/api/child` only a device credential counts, and only published videos exist
 * at all.
 */
import type { DeviceSession, Member } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import type { MediaBackend } from "./backend.ts";
import { mediaKeys, stagingKeys } from "./keys.ts";
import { resolveRange } from "./range.ts";

export interface MediaPath {
  readonly audience: "parent" | "child";
  readonly videoId: string;
  readonly thumbnail: boolean;
}

export const mediaPath = (pathname: string): MediaPath | null => {
  const match = /^\/api\/(child\/)?media\/([A-Za-z0-9_-]+)(\/thumbnail)?$/.exec(pathname);
  return match?.[2]
    ? {
        audience: match[1] ? "child" : "parent",
        videoId: match[2],
        thumbnail: match[3] !== undefined,
      }
    : null;
};

const problem = (status: number, headers: Record<string, string> = {}) =>
  HttpServerResponse.empty({ status, headers: { "Cache-Control": "no-store", ...headers } });

/** The picture of a link not yet imported. */
export const previewPath = (pathname: string) =>
  /^\/api\/media\/imports\/([A-Za-z0-9_-]+)$/.exec(pathname)?.[1] ?? null;

/** For the household's parents, like the rest of their library. */
export const makePreviewRoute = (
  backend: MediaBackend,
  member: Effect.Effect<Member | null, never, HttpServerRequest.HttpServerRequest>,
) => {
  const { bucket, jobs } = backend;

  return (importId: string) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      if (request.method !== "GET") return problem(405, { Allow: "GET" });
      const caller = yield* member;
      if (!caller) return problem(401);
      const { householdId } = caller;
      if (!householdId) return problem(403);
      const record = yield* jobs.findImport(householdId, importId);
      if (!record?.has_preview) return problem(404);
      const object = yield* bucket
        .get(stagingKeys(householdId, importId).preview)
        .pipe(Effect.orDie);
      if (!object?.readable) return problem(404);
      return HttpServerResponse.raw(
        new Response(object.readable, {
          headers: {
            "Cache-Control": "private, no-store",
            "Content-Type": "image/jpeg",
            "Content-Length": String(object.size),
            "X-Content-Type-Options": "nosniff",
          },
        }),
      );
    });
};

/**
 * The bytes of a video or its picture, with ranges. Whoever calls this has
 * already decided that the caller may have them.
 */
export const makeSendMedia = (backend: MediaBackend) => {
  const { bucket } = backend;

  return (
    householdId: string,
    videoId: string,
    thumbnail: boolean,
    video: { readonly customThumbnail: boolean; readonly thumbnailGeneration: string | null },
  ) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const keys = mediaKeys(householdId, videoId);
      const key = !thumbnail
        ? keys.video
        : video.customThumbnail
          ? keys.picture(video.thumbnailGeneration)
          : keys.thumbnail;
      const head = yield* bucket.head(key).pipe(Effect.orDie);
      if (!head) return problem(404);

      const range = resolveRange(request.headers.range ?? null, head.size);
      if (range.type === "unsatisfiable") {
        return problem(416, { "Content-Range": `bytes */${head.size}` });
      }

      const partial = range.type === "partial";
      const length = partial ? range.end - range.start + 1 : head.size;
      const headers: Record<string, string> = {
        "Accept-Ranges": "bytes",
        // Never let a shared cache, Cloudflare's included, keep private media.
        "Cache-Control": "private, no-store",
        "Content-Type": thumbnail ? "image/jpeg" : "video/mp4",
        "Content-Length": String(length),
        "X-Content-Type-Options": "nosniff",
        ...(partial ? { "Content-Range": `bytes ${range.start}-${range.end}/${head.size}` } : {}),
      };
      const status = partial ? 206 : 200;
      if (request.method === "HEAD") return HttpServerResponse.empty({ status, headers });

      const object = yield* bucket
        .get(key, partial ? { range: { offset: range.start, length } } : undefined)
        .pipe(Effect.orDie);
      if (!object?.readable) return problem(404);
      return HttpServerResponse.raw(new Response(object.readable, { status, headers }));
    });
};

export const makeMediaRoute = (
  backend: MediaBackend,
  member: Effect.Effect<Member | null, never, HttpServerRequest.HttpServerRequest>,
  device: Effect.Effect<DeviceSession | null, never, HttpServerRequest.HttpServerRequest>,
) => {
  const { library } = backend;
  const send = makeSendMedia(backend);

  return (path: MediaPath) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      if (request.method !== "GET" && request.method !== "HEAD") {
        return problem(405, { Allow: "GET, HEAD" });
      }

      const caller = path.audience === "child" ? yield* device : yield* member;
      if (!caller) return problem(401);
      const { householdId } = caller;
      if (!householdId) return problem(403);

      // Another household's media is indistinguishable from media that never existed.
      const video = yield* library(householdId).playable(path.videoId);
      if (!video || (path.audience === "child" && !video.published)) return problem(404);

      return yield* send(householdId, path.videoId, path.thumbnail, video);
    });
};

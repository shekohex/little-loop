/**
 * The manifest and atlases clients draw from. A signed-in adult or a child's
 * device may read them. Under `/api/child` only a device credential counts,
 * which is where a child's browser sends its cookie.
 */
import type { DeviceSession, Member } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import type { MediaBackend } from "../media/backend.ts";
import { type Sprites, spriteKeys } from "./packs.ts";

export interface SpritePath {
  readonly audience: "any" | "child";
  /** The atlas's hash, or `null` for the manifest. */
  readonly atlas: string | null;
}

export const spritePath = (pathname: string): SpritePath | null => {
  const match = /^\/api\/(child\/)?sprites\/(?:manifest|atlas\/([0-9a-f]{64})\.webp)$/.exec(
    pathname,
  );
  return match ? { audience: match[1] ? "child" : "any", atlas: match[2] ?? null } : null;
};

const problem = (status: number, headers: Record<string, string> = {}) =>
  HttpServerResponse.empty({ status, headers: { "Cache-Control": "no-store", ...headers } });

export const makeSpriteRoute = (
  backend: MediaBackend,
  sprites: Sprites,
  member: Effect.Effect<Member | null, never, HttpServerRequest.HttpServerRequest>,
  device: Effect.Effect<DeviceSession | null, never, HttpServerRequest.HttpServerRequest>,
) => {
  const { bucket } = backend;

  return (path: SpritePath) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      if (request.method !== "GET" && request.method !== "HEAD") {
        return problem(405, { Allow: "GET, HEAD" });
      }
      const allowed =
        (yield* device) !== null || (path.audience === "any" && (yield* member) !== null);
      if (!allowed) return problem(401);

      const asked = request.headers["if-none-match"];
      const head = request.method === "HEAD";

      if (path.atlas === null) {
        const base = path.audience === "child" ? "/api/child/sprites" : "/api/sprites";
        const manifest = yield* sprites.manifest(base);
        const etag = `"${manifest.revision}"`;
        // Asked every time, and usually answered with nothing but "unchanged".
        const headers = { "Cache-Control": "private, no-cache", ETag: etag };
        if (asked === etag) return HttpServerResponse.empty({ status: 304, headers });
        if (head) return HttpServerResponse.empty({ status: 200, headers });
        return HttpServerResponse.jsonUnsafe(manifest, { headers });
      }

      const etag = `"${path.atlas}"`;
      const headers: Record<string, string> = {
        // The name is the content, so it can be kept for good. `private`, so a
        // shared cache never answers someone who has no credential.
        "Cache-Control": "private, max-age=31536000, immutable",
        ETag: etag,
        "X-Content-Type-Options": "nosniff",
      };
      const key = spriteKeys.atlas(path.atlas);
      const stored = yield* bucket.head(key).pipe(Effect.orDie);
      if (!stored) return problem(404);
      if (asked === etag) return HttpServerResponse.empty({ status: 304, headers });
      headers["Content-Type"] = "image/webp";
      headers["Content-Length"] = String(stored.size);
      if (head) return HttpServerResponse.empty({ status: 200, headers });
      const object = yield* bucket.get(key).pipe(Effect.orDie);
      if (!object?.readable) return problem(404);
      return HttpServerResponse.raw(new Response(object.readable, { headers }));
    });
};

import type * as Workerd from "@alchemy.run/workerd";
import type { Member } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import type { MediaRecord } from "../library/repository.ts";
import { resolveRange } from "./range.ts";
import { sampleClip } from "./sample.ts";

interface HouseholdMedia {
  readonly find: (householdId: string, id: string) => Effect.Effect<MediaRecord | null>;
  readonly put: (householdId: string, media: MediaRecord) => Effect.Effect<void>;
}

const problem = (status: number, headers: Record<string, string> = {}) =>
  HttpServerResponse.empty({ status, headers: { "Cache-Control": "no-store", ...headers } });

/** Until importing exists, every household has this one clip to play. */
const sampleId = "sample";

/**
 * `GET /api/media/:id`. Private media is only ever reachable through here:
 * session first, then a lookup scoped to the caller's own household, then the
 * bytes from the bucket.
 */
export const makeMediaRoute = (options: {
  readonly bucket: Effect.Success<ReturnType<typeof Workerd.R2.ReadWriteBucket>>;
  readonly library: HouseholdMedia;
  readonly member: Effect.Effect<Member | null, never, HttpServerRequest.HttpServerRequest>;
}) => {
  const { bucket, library } = options;

  const addSample = Effect.fn("media.addSample")(function* (householdId: string) {
    const record: MediaRecord = {
      id: sampleId,
      storageKey: `${householdId}/${sampleId}.mp4`,
      contentType: "video/mp4",
    };
    yield* bucket.put(record.storageKey, sampleClip()).pipe(Effect.orDie);
    yield* library.put(householdId, record);
    return record;
  });

  return (mediaId: string) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      if (request.method !== "GET" && request.method !== "HEAD") {
        return problem(405, { Allow: "GET, HEAD" });
      }

      const member = yield* options.member;
      if (!member) return problem(401);
      const { householdId } = member;
      if (!householdId) return problem(403);

      // Another household's media is indistinguishable from media that never existed.
      const record =
        (yield* library.find(householdId, mediaId)) ??
        (mediaId === sampleId ? yield* addSample(householdId) : null);
      if (!record) return problem(404);
      const head = yield* bucket.head(record.storageKey).pipe(Effect.orDie);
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
        "Content-Type": record.contentType,
        "Content-Length": String(length),
        "X-Content-Type-Options": "nosniff",
        ...(partial ? { "Content-Range": `bytes ${range.start}-${range.end}/${head.size}` } : {}),
      };
      const status = partial ? 206 : 200;
      if (request.method === "HEAD") return HttpServerResponse.empty({ status, headers });

      const object = yield* bucket
        .get(record.storageKey, partial ? { range: { offset: range.start, length } } : {})
        .pipe(Effect.orDie);
      if (!object?.readable) return problem(404);
      return HttpServerResponse.raw(new Response(object.readable, { status, headers }));
    });
};

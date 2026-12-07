/**
 * `/api/internal/jobs/*`, for the media processor alone. It shares a generated
 * token with the server and reaches it on the private network; anything that
 * arrived through Cloudflare is refused before the token is even looked at.
 */
import { MediaFailure, maxDurationSeconds, maxUploadBytes } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import type { JobKey, JobKind } from "../jobs/repository.ts";
import type { MediaBackend } from "./backend.ts";
import { mediaKeys } from "./keys.ts";
import type { Uploads } from "./uploads.ts";

const Completion = Schema.Struct({
  video: Schema.NullOr(
    Schema.Struct({
      durationMs: Schema.Number,
      width: Schema.Number,
      height: Schema.Number,
      videoCodec: Schema.String,
      audioCodec: Schema.NullOr(Schema.String),
    }),
  ),
});

const Failure = Schema.Struct({
  failure: MediaFailure,
  detail: Schema.String,
  retry: Schema.Boolean,
});

const answer = (status: number) => HttpServerResponse.empty({ status });

const sameSecret = (given: string, expected: string) => {
  const encoder = new TextEncoder();
  const a = encoder.encode(given);
  const b = encoder.encode(expected);
  // workerd's constant-time comparison, which needs equal lengths.
  const subtle = crypto.subtle as unknown as {
    timingSafeEqual: (a: Uint8Array, b: Uint8Array) => boolean;
  };
  return a.byteLength === b.byteLength && subtle.timingSafeEqual(a, b);
};

const jobKinds: ReadonlyArray<string> = ["ingest", "thumbnail"] satisfies JobKind[];

export const makeProcessorRoute = (
  backend: MediaBackend,
  uploads: Uploads,
  token: Effect.Effect<Redacted.Redacted<string>>,
) => {
  const { bucket, library, jobs } = backend;

  /** Gives up on a video or picture: its bytes go, and the parent is told why. */
  const settle = Effect.fn("processor.settle")(function* (key: JobKey, failure: MediaFailure) {
    const keys = mediaKeys(key.householdId, key.videoId);
    if (key.kind === "thumbnail") {
      yield* bucket.delete(keys.image).pipe(Effect.orDie);
      return;
    }
    yield* bucket.delete([keys.source, keys.video, keys.thumbnail]).pipe(Effect.orDie);
    yield* library(key.householdId).failProcessing(key.videoId, failure);
  });

  const claim = Effect.fn("processor.claim")(function* (kind: JobKind) {
    // The processor asking for work is also the clock for forgotten uploads.
    for (const upload of yield* jobs.takeAbandoned()) {
      yield* uploads.destroy(upload.householdId, upload.videoId);
      yield* Effect.logInfo("abandoned upload removed", upload);
    }
    const claimed = yield* jobs.claim(kind);
    if (!claimed) return answer(204);
    if (claimed.type === "exhausted") {
      yield* settle(claimed.key, "internal");
      return answer(204);
    }
    return HttpServerResponse.jsonUnsafe({
      ...claimed.key,
      lease: claimed.lease,
      sourceBytes: claimed.bytes,
      limits: { maxBytes: maxUploadBytes, maxDurationSeconds },
    });
  });

  /** Everything stored for a video that was deleted while it was processed. */
  const sweepIfGone = Effect.fn("processor.sweepIfGone")(function* (key: JobKey) {
    if (yield* library(key.householdId).video(key.videoId)) return;
    yield* bucket.delete(mediaKeys(key.householdId, key.videoId).all).pipe(Effect.orDie);
  });

  const complete = Effect.fn("processor.complete")(function* (
    key: JobKey,
    lease: string,
    result: typeof Completion.Type,
  ) {
    const keys = mediaKeys(key.householdId, key.videoId);
    // Sizes come from storage, not from what the processor says.
    const size = (object: string) =>
      bucket.head(object).pipe(
        Effect.orDie,
        Effect.map((head) => head?.size ?? 0),
      );
    if (key.kind === "thumbnail") {
      const bytes = yield* size(keys.customThumbnail);
      if (bytes === 0) return answer(409);
      yield* library(key.householdId).setThumbnail(key.videoId, bytes);
      yield* bucket.delete(keys.image).pipe(Effect.orDie);
    } else {
      const video = yield* size(keys.video);
      const thumbnail = yield* size(keys.thumbnail);
      if (video === 0 || thumbnail === 0 || !result.video) return answer(409);
      yield* library(key.householdId).finishProcessing(key.videoId, {
        ...result.video,
        storedBytes: video + thumbnail,
      });
      yield* bucket.delete(keys.source).pipe(Effect.orDie);
    }
    yield* sweepIfGone(key);
    yield* jobs.finish(key, lease);
    return answer(204);
  });

  /** Which object a job reads, and which it may write. */
  const sourceKey = (key: JobKey) => {
    const keys = mediaKeys(key.householdId, key.videoId);
    return key.kind === "ingest" ? keys.source : keys.image;
  };
  const outputKey = (key: JobKey, name: string) => {
    const keys = mediaKeys(key.householdId, key.videoId);
    if (key.kind === "thumbnail") {
      return name === "thumbnail.jpg" ? keys.customThumbnail : null;
    }
    return name === "video.mp4" ? keys.video : name === "thumbnail.jpg" ? keys.thumbnail : null;
  };

  return (url: URL) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      if (request.headers["cf-ray"] || request.headers["cf-connecting-ip"]) return answer(404);
      const given = request.headers.authorization ?? "";
      if (!sameSecret(given, `Bearer ${Redacted.value(yield* token)}`)) return answer(401);

      if (url.pathname === "/api/internal/jobs/claim" && request.method === "POST") {
        const kind = url.searchParams.get("kind") ?? "";
        return jobKinds.includes(kind) ? yield* claim(kind as JobKind) : answer(404);
      }

      const match = /^\/api\/internal\/jobs\/(ingest|thumbnail)\/([\w-]+)\/([\w-]+)\/(.+)$/.exec(
        url.pathname,
      );
      if (!match) return answer(404);
      const [, kind, householdId, videoId, action] = match as unknown as [
        string,
        JobKind,
        string,
        string,
        string,
      ];
      const key: JobKey = { kind, householdId, videoId };
      const lease = url.searchParams.get("lease") ?? "";
      // A processor that lost the job, or whose video was deleted, gets nothing.
      if (!(yield* jobs.holdLease(key, lease))) {
        yield* sweepIfGone(key);
        return answer(409);
      }

      if (action === "heartbeat") return answer(204);
      if (action === "source") {
        const object = yield* bucket.get(sourceKey(key)).pipe(Effect.orDie);
        if (!object?.readable) return answer(404);
        return HttpServerResponse.raw(
          new Response(object.readable, { headers: { "Content-Length": String(object.size) } }),
        );
      }
      if (action.startsWith("outputs/") && request.method === "PUT") {
        const target = outputKey(key, action.slice("outputs/".length));
        const body = (request.source as Request).body;
        if (!target || !body) return answer(404);
        yield* bucket.put(target, body as unknown as ReadableStream).pipe(Effect.orDie);
        return answer(204);
      }
      if (action === "complete") {
        const result = yield* Schema.decodeUnknownEffect(Completion)(yield* request.json);
        return yield* complete(key, lease, result);
      }
      if (action === "fail") {
        const report = yield* Schema.decodeUnknownEffect(Failure)(yield* request.json);
        const state = yield* jobs.fail(key, lease, report.failure, report.detail, report.retry);
        yield* Effect.logWarning("media job failed", { ...key, ...report, state });
        if (state === "failed") yield* settle(key, report.failure);
        return answer(204);
      }
      return answer(404);
    });
};

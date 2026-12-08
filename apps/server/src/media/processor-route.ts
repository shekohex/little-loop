/**
 * `/api/internal/jobs/*`, for the media processor's coordinator alone, on the
 * private network: anything that arrived through Cloudflare is refused before a
 * token is looked at.
 *
 * Two kinds of token. The processor's own, which Alchemy generates, can only
 * ask for work and say how it is. Each job comes with a token of its own that
 * opens that job's source and outputs and nothing else, for as long as the job
 * is held. A look or a download also comes with the importer settings it needs.
 *
 * The processor's own token has one more use: giving a server that has no
 * sprite pack at all its first one (`/api/internal/sprites/seed`).
 */
import {
  ImportFailure,
  MediaFailure,
  maxDurationSeconds,
  maxUploadBytes,
  spriteLimits,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import type { Imports } from "../importing/imports.ts";
import { canonical, scrub } from "../importing/link.ts";
import type { ImporterSettingsStore } from "../importing/settings.ts";
import type { JobKey, JobKind } from "../jobs/repository.ts";
import { type Sprites, spriteKeys, spriteScope } from "../sprites/packs.ts";
import type { MediaBackend } from "./backend.ts";
import { mediaKeys, stagingKeys } from "./keys.ts";
import type { Uploads } from "./uploads.ts";

const Found = Schema.Struct({
  title: Schema.NullOr(Schema.String),
  durationMs: Schema.NullOr(Schema.Number),
  canonicalUrl: Schema.NullOr(Schema.String),
  provider: Schema.String,
  sizeBytes: Schema.NullOr(Schema.Number),
});

const Completion = Schema.Struct({
  video: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        durationMs: Schema.Number,
        width: Schema.Number,
        height: Schema.Number,
        videoCodec: Schema.String,
        audioCodec: Schema.NullOr(Schema.String),
      }),
    ),
  ),
  /** What a look or a download learned. */
  found: Schema.optional(Found),
  /** What the decoder made of a sprite pack, checked by its own module. */
  sprites: Schema.optional(Schema.Unknown),
});

const Failure = Schema.Struct({
  failure: Schema.Union([MediaFailure, ImportFailure]),
  detail: Schema.String,
  retry: Schema.Boolean,
});

const Heartbeat = Schema.Struct({ progress: Schema.optional(Schema.Number) });

const Status = Schema.Struct({
  disk: Schema.NullOr(Schema.Struct({ freeBytes: Schema.Number, totalBytes: Schema.Number })),
  decoder: Schema.Boolean,
  tokenServer: Schema.Boolean,
  deployCookies: Schema.Array(Schema.String),
  deployProxy: Schema.Boolean,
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

const jobKinds: ReadonlyArray<string> = [
  "ingest",
  "thumbnail",
  "probe",
  "download",
  "sprites",
] satisfies JobKind[];

export interface ImportBounds {
  readonly maxBytes: number;
  readonly maxDurationSeconds: number;
  /** How long one look or download may take, start to end. */
  readonly wallSeconds: number;
}

export const makeProcessorRoute = (
  backend: MediaBackend,
  uploads: Uploads,
  imports: Imports,
  settings: ImporterSettingsStore,
  sprites: Sprites,
  bounds: ImportBounds,
  token: Effect.Effect<Redacted.Redacted<string>>,
  /** Written to the audit log, which another object keeps. */
  seeded: (id: string, version: number, slots: ReadonlyArray<string>) => Effect.Effect<unknown>,
) => {
  const { bucket, library, jobs } = backend;

  const remove = (keys: string | string[]) => bucket.delete(keys).pipe(Effect.orDie);

  /** Gives up on a job's subject: its bytes go, and the parent is told why. */
  const settle = Effect.fn("processor.settle")(function* (
    key: JobKey,
    failure: MediaFailure | ImportFailure,
    imported: boolean,
  ) {
    if (key.kind === "sprites") return yield* sprites.giveUp(key.videoId, failure);
    const keys = mediaKeys(key.householdId, key.videoId);
    if (key.kind === "thumbnail") return yield* remove(keys.image);
    if (imported || key.kind !== "ingest") {
      // Nothing of a failed import ever reaches the library.
      yield* remove(stagingKeys(key.householdId, key.videoId).work);
      return yield* jobs.failImport(key.householdId, key.videoId, failure);
    }
    yield* remove([keys.source, keys.video, keys.thumbnail]);
    yield* library(key.householdId).failProcessing(key.videoId, failure as MediaFailure);
  });

  const claim = Effect.fn("processor.claim")(function* (kind: JobKind) {
    // The processor asking for work is also the clock for forgotten things.
    for (const upload of yield* jobs.takeAbandoned()) {
      yield* uploads.destroy(upload.householdId, upload.videoId);
      yield* Effect.logInfo("abandoned upload removed", upload);
    }
    yield* imports.sweep();
    const claimed = yield* jobs.claim(kind);
    if (!claimed) return answer(204);
    const { record } = claimed;
    if (claimed.type === "exhausted") {
      yield* Effect.logWarning("media job given up", { ...claimed.key });
      yield* settle(claimed.key, "internal", record !== null);
      return answer(204);
    }
    const goesOut = record !== null && (kind === "probe" || kind === "download");
    return HttpServerResponse.jsonUnsafe({
      ...claimed.key,
      token: claimed.token,
      sourceBytes: claimed.bytes,
      limits: record
        ? bounds
        : {
            maxBytes: kind === "sprites" ? spriteLimits.packBytes : maxUploadBytes,
            maxDurationSeconds,
            wallSeconds: bounds.wallSeconds,
          },
      // Which video to look for. Only for the jobs that go and look.
      link: goesOut ? { source: record.source, ref: record.ref } : null,
      settings: goesOut ? yield* settings.forJob(record.source) : null,
    });
  });

  /** Everything stored for a job whose video or import is gone. */
  const sweepIfGone = Effect.fn("processor.sweepIfGone")(function* (key: JobKey) {
    if (key.kind === "sprites") {
      // Whoever sent it was answered and has left: whatever arrived since goes.
      if (!(yield* jobs.spriteUpload(key.videoId))) yield* remove(spriteKeys.upload(key.videoId));
      return;
    }
    const staged = stagingKeys(key.householdId, key.videoId);
    const record = yield* jobs.findImport(key.householdId, key.videoId);
    if (!record) yield* remove(staged.all);
    if (key.kind === "probe" || key.kind === "download" || record) return;
    if (yield* library(key.householdId).video(key.videoId)) return;
    yield* remove(mediaKeys(key.householdId, key.videoId).all);
  });

  const size = (object: string) =>
    bucket.head(object).pipe(
      Effect.orDie,
      // Sizes come from storage, not from what the processor says.
      Effect.map((head) => head?.size ?? 0),
    );

  const complete = Effect.fn("processor.complete")(function* (
    key: JobKey,
    lease: string,
    result: typeof Completion.Type,
    imported: boolean,
  ) {
    const keys = mediaKeys(key.householdId, key.videoId);
    const found = result.found && {
      ...result.found,
      title: result.found.title?.slice(0, 300) ?? null,
      canonicalUrl: result.found.canonicalUrl && canonical(result.found.canonicalUrl),
    };

    if (key.kind === "sprites") {
      yield* sprites.finish(key.videoId, result.sprites);
      yield* jobs.finish(key, lease);
    } else if (key.kind === "probe") {
      if (!found) return answer(409);
      const preview = yield* size(stagingKeys(key.householdId, key.videoId).preview);
      yield* jobs.probed(key, lease, found, preview > 0);
    } else if (key.kind === "download") {
      const bytes = yield* size(stagingKeys(key.householdId, key.videoId).source);
      if (!found || bytes === 0) return answer(409);
      yield* jobs.downloaded(key, lease, found, bytes);
    } else if (key.kind === "thumbnail") {
      const bytes = yield* size(keys.customThumbnail);
      if (bytes === 0) return answer(409);
      yield* library(key.householdId).setThumbnail(key.videoId, bytes);
      yield* remove(keys.image);
      yield* jobs.finish(key, lease);
    } else if (imported) {
      if (!result.video || !(yield* imports.promote(key, lease, result.video))) return answer(409);
    } else {
      const video = yield* size(keys.video);
      const thumbnail = yield* size(keys.thumbnail);
      if (video === 0 || thumbnail === 0 || !result.video) return answer(409);
      yield* library(key.householdId).finishProcessing(key.videoId, {
        ...result.video,
        storedBytes: video + thumbnail,
      });
      yield* remove(keys.source);
      yield* sweepIfGone(key);
      yield* jobs.finish(key, lease);
    }
    return answer(204);
  });

  /** Which object a job reads, and which it may write. */
  const sourceKey = (key: JobKey, imported: boolean) => {
    if (key.kind === "sprites") return spriteKeys.source(key.videoId);
    if (key.kind === "thumbnail") return mediaKeys(key.householdId, key.videoId).image;
    if (key.kind !== "ingest") return null;
    return imported
      ? stagingKeys(key.householdId, key.videoId).source
      : mediaKeys(key.householdId, key.videoId).source;
  };
  const outputKey = (key: JobKey, name: string, imported: boolean) => {
    if (key.kind === "sprites") {
      const atlas = /^atlas-(\d{1,2})\.webp$/.exec(name)?.[1];
      return atlas !== undefined && Number(atlas) < spriteLimits.animations
        ? spriteKeys.staged(key.videoId, Number(atlas))
        : null;
    }
    const staged = stagingKeys(key.householdId, key.videoId);
    const keys = mediaKeys(key.householdId, key.videoId);
    if (key.kind === "probe") return name === "preview.jpg" ? staged.preview : null;
    if (key.kind === "download") return name === "source" ? staged.source : null;
    if (key.kind === "thumbnail") {
      return name === "thumbnail.jpg" ? keys.customThumbnail : null;
    }
    const target = imported ? staged : keys;
    return name === "video.mp4" ? target.video : name === "thumbnail.jpg" ? target.thumbnail : null;
  };

  return (url: URL) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      if (request.headers["cf-ray"] || request.headers["cf-connecting-ip"]) return answer(404);
      const given = (request.headers.authorization ?? "").replace(/^Bearer /, "");

      if (url.pathname === "/api/internal/status" && request.method === "POST") {
        if (!sameSecret(given, Redacted.value(yield* token))) return answer(401);
        const status = yield* Schema.decodeUnknownEffect(Status)(yield* request.json);
        yield* jobs.reportProcessor(status);
        return answer(204);
      }

      // Only into an empty server, so this token can never replace a pack.
      if (url.pathname === "/api/internal/sprites/seed" && request.method === "POST") {
        if (!sameSecret(given, Redacted.value(yield* token))) return answer(401);
        if ((yield* jobs.spritePacks()).length > 0) return answer(204);
        const length = Number(request.headers["content-length"] ?? Number.NaN);
        if (!(length <= spriteLimits.packBytes)) return answer(413);
        const bytes = yield* Effect.promise(
          async () => new Uint8Array(await (request.source as Request).arrayBuffer()),
        );
        const outcome = yield* sprites.upload(bytes, "server");
        if (!outcome.ok) return HttpServerResponse.jsonUnsafe(outcome, { status: 422 });
        const slots = yield* sprites.activate(outcome.id, outcome.version, null, "server");
        yield* seeded(outcome.id, outcome.version, slots ?? []);
        return HttpServerResponse.jsonUnsafe({ ...outcome, slots });
      }

      if (url.pathname === "/api/internal/jobs/claim" && request.method === "POST") {
        if (!sameSecret(given, Redacted.value(yield* token))) return answer(401);
        const kind = url.searchParams.get("kind") ?? "";
        return jobKinds.includes(kind) ? yield* claim(kind as JobKind) : answer(404);
      }

      const match =
        /^\/api\/internal\/jobs\/(ingest|thumbnail|probe|download|sprites)\/([\w-]+)\/([\w-]+)\/(.+)$/.exec(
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
      if (kind === "sprites" && householdId !== spriteScope) return answer(404);

      const progress =
        action === "heartbeat"
          ? yield* request.json.pipe(
              Effect.flatMap(Schema.decodeUnknownEffect(Heartbeat)),
              Effect.map((body) => body.progress ?? null),
              Effect.orElseSucceed(() => null),
            )
          : null;
      // Without this job's token, or once the job was taken away: nothing.
      const held = given ? yield* jobs.holdLease(key, given, progress) : null;
      if (!held) {
        yield* sweepIfGone(key);
        return answer(409);
      }
      const imported = (yield* jobs.findImport(householdId, videoId)) !== null;

      if (action === "heartbeat") {
        const late = Date.now() - held.claimedAt > (bounds.wallSeconds + 60) * 1000;
        // The coordinator stops itself; this is for one that did not.
        if (late && (kind === "probe" || kind === "download")) {
          yield* jobs.fail(key, given, "timeout", "ran past its time", false);
          yield* settle(key, "timeout", true);
          return answer(409);
        }
        return answer(204);
      }
      if (action === "source" && request.method === "GET") {
        const source = sourceKey(key, imported);
        const object = source ? yield* bucket.get(source).pipe(Effect.orDie) : null;
        if (!object?.readable) return answer(404);
        return HttpServerResponse.raw(
          new Response(object.readable, { headers: { "Content-Length": String(object.size) } }),
        );
      }
      if (action.startsWith("outputs/") && request.method === "PUT") {
        const target = outputKey(key, action.slice("outputs/".length), imported);
        const body = (request.source as Request).body;
        const length = Number(request.headers["content-length"] ?? Number.NaN);
        if (!target || !body) return answer(404);
        // A download is held to the same size here as where it was fetched.
        if (kind === "download" && !(length <= bounds.maxBytes)) return answer(413);
        yield* bucket.put(target, body as unknown as ReadableStream).pipe(Effect.orDie);
        return answer(204);
      }
      if (action === "complete") {
        const result = yield* Schema.decodeUnknownEffect(Completion)(yield* request.json);
        return yield* complete(key, given, result, imported);
      }
      if (action === "fail") {
        const report = yield* Schema.decodeUnknownEffect(Failure)(yield* request.json);
        const detail = scrub(report.detail);
        const state = yield* jobs.fail(key, given, report.failure, detail, report.retry);
        yield* Effect.logWarning("media job failed", { ...key, ...report, detail, state });
        if (state === "failed") yield* settle(key, report.failure, imported);
        return answer(204);
      }
      return answer(404);
    });
};

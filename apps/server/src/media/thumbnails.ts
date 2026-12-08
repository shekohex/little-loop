/**
 * A picture chosen by a parent: a frame their device took from the video, or an
 * image of their own. Either way it is only shown after the media processor has
 * decoded it and written it again.
 */
import { maxThumbnailBytes, NotFound, UploadRejected } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import type { MediaBackend } from "./backend.ts";
import { mediaKeys } from "./keys.ts";
import { refusedFor } from "./refusals.ts";

const isImage = (bytes: Uint8Array) => {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = ascii(1, 4) === "PNG" && bytes[0] === 0x89;
  const webp = ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  return jpeg || png || webp;
};

/** How long the request waits for the processor before answering anyway. */
const patience = 20_000;

export const makeThumbnails = (backend: MediaBackend) => {
  const { bucket, library, jobs } = backend;

  const ready = Effect.fn("thumbnails.ready")(function* (householdId: string, videoId: string) {
    if (!(yield* library(householdId).playable(videoId))) return yield* new NotFound();
  });

  const replace = Effect.fn("thumbnails.replace")(function* (
    householdId: string,
    videoId: string,
    contentLength: number,
    read: Effect.Effect<Uint8Array>,
  ) {
    yield* ready(householdId, videoId);
    if (!(contentLength <= maxThumbnailBytes)) {
      return yield* new UploadRejected({ reason: "too-large" });
    }
    const bytes = yield* read;
    if (!isImage(bytes)) return yield* new UploadRejected({ reason: "unsupported-format" });

    const refused = yield* jobs.roomFor(
      householdId,
      bytes.byteLength,
      (yield* library(householdId).overview()).storageBytes,
    );
    if (refused) return yield* refusedFor(refused);

    const key = { householdId, videoId, kind: "thumbnail" } as const;
    const generation = [...crypto.getRandomValues(new Uint8Array(16))]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    yield* bucket
      .put(mediaKeys(householdId, videoId).pictureUpload(generation), bytes)
      .pipe(Effect.orDie);
    // Takes the place of any choice still on its way.
    yield* jobs.add(key, bytes.byteLength, null, generation);

    const until = Date.now() + patience;
    let state = yield* jobs.state(key);
    while ((state === "queued" || state === "running") && Date.now() < until) {
      yield* Effect.sleep("200 millis");
      state = yield* jobs.state(key);
    }
    if (state === "failed") return yield* new UploadRejected({ reason: "damaged" });
    if (state !== "done") return yield* new UploadRejected({ reason: "storage" });
    return (yield* library(householdId).video(videoId)) ?? (yield* new NotFound());
  });

  /** Back to the picture taken from the video. */
  const reset = Effect.fn("thumbnails.reset")(function* (householdId: string, videoId: string) {
    yield* ready(householdId, videoId);
    // A picture still being made is no longer wanted either.
    yield* jobs.forget({ householdId, videoId, kind: "thumbnail" });
    const cleared = yield* library(householdId).clearThumbnail(videoId);
    if (!cleared) return yield* new NotFound();
    yield* bucket
      .delete(mediaKeys(householdId, videoId).picture(cleared.generation))
      .pipe(Effect.orDie);
    return cleared.video;
  });

  return { replace, reset };
};

export type Thumbnails = ReturnType<typeof makeThumbnails>;

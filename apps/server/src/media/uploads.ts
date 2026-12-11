/**
 * Getting a video in, and taking it out again. A file arrives in parts into a
 * multipart upload; an upload that is cancelled, refused or abandoned is
 * aborted, so no partial bytes stay behind.
 */
import {
  ConfirmationRequired,
  Conflict,
  isVideoFileName,
  maxUploadBytes,
  type NewUpload,
  NotFound,
  titleMaxLength,
  type Upload,
  UploadRejected,
  uploadPartBytes,
} from "@littleloop/shared";
import type { R2Error } from "alchemy/Workers/Workerd/R2";
import * as Effect from "effect/Effect";
import type { MediaBackend } from "./backend.ts";
import { mediaKeys } from "./keys.ts";
import { refusedFor } from "./refusals.ts";

const partCount = (size: number) => Math.ceil(size / uploadPartBytes);

export const partLength = (size: number, partNumber: number) =>
  partNumber < partCount(size) ? uploadPartBytes : size - uploadPartBytes * (partCount(size) - 1);

/** MP4 and QuickTime start with a named box; WebM and Matroska with EBML. */
const looksLikeVideo = (bytes: Uint8Array) => {
  const box = String.fromCharCode(...bytes.subarray(4, 8));
  const ebml = bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  return ebml || ["ftyp", "moov", "mdat", "wide", "free", "skip", "pnot"].includes(box);
};

/** The bucket failing is something to tell the parent, not to crash on. */
const stored = <A>(effect: Effect.Effect<A, R2Error>) =>
  effect.pipe(
    Effect.catchTag("R2Error", (error) =>
      Effect.logError("media storage failed", error.message).pipe(
        Effect.andThen(Effect.fail(new UploadRejected({ reason: "storage" }))),
      ),
    ),
  );

export const makeUploads = (backend: MediaBackend, abandonAfterMs: number) => {
  const { bucket, library, jobs } = backend;
  const ingest = (householdId: string, videoId: string) =>
    ({ householdId, videoId, kind: "ingest" }) as const;

  /**
   * Gives up the parts of one multipart upload. If the store cannot be told,
   * the record stays and the next reconciliation tries again.
   */
  const abort = (householdId: string, videoId: string, uploadId: string) =>
    bucket.resumeMultipartUpload(mediaKeys(householdId, videoId).source, uploadId).pipe(
      Effect.flatMap((upload) => upload.abort()),
      Effect.andThen(jobs.forgetMultipart(uploadId)),
      Effect.catchTag("R2Error", (error) => Effect.logWarning("abort upload", error.message)),
    );

  /**
   * Removes a video and every byte of it. Bytes go before the record, so a
   * failure half way leaves something that can be deleted again, not an orphan.
   */
  const destroy = Effect.fn("uploads.destroy")(function* (householdId: string, videoId: string) {
    // First, so a processor still working on it can no longer write.
    yield* jobs.forgetVideo(householdId, videoId);
    const open = new Set(
      (yield* jobs.multipartsOf(householdId, videoId)).map((upload) => upload.uploadId),
    );
    const upload = yield* library(householdId).upload(videoId);
    if (upload) open.add(upload.uploadId);
    for (const uploadId of open) yield* abort(householdId, videoId, uploadId);
    const keys = mediaKeys(householdId, videoId);
    const picture = keys.picture(yield* library(householdId).thumbnailGeneration(videoId));
    yield* bucket.delete([...new Set([...keys.all, picture])]).pipe(Effect.orDie);
    return yield* library(householdId).removeVideo(videoId);
  });

  const describe = (
    videoId: string,
    size: number,
    parts: ReadonlyArray<{ readonly partNumber: number }>,
  ): Upload => ({
    videoId,
    size,
    partBytes: uploadPartBytes,
    partCount: partCount(size),
    received: parts.map((part) => part.partNumber),
  });

  const start = Effect.fn("uploads.start")(function* (householdId: string, input: NewUpload) {
    if (!isVideoFileName(input.fileName)) {
      return yield* new UploadRejected({ reason: "unsupported-format" });
    }
    if (input.size > maxUploadBytes) return yield* new UploadRejected({ reason: "too-large" });
    if (input.size === 0) return yield* new UploadRejected({ reason: "damaged" });

    const videoId = crypto.randomUUID();
    // The room, and the deadline with it, are recorded first, so even a crash
    // after this gets cleaned up.
    const refused = yield* jobs.admitUpload(
      ingest(householdId, videoId),
      input.size,
      (yield* library(householdId).overview()).storageBytes,
      abandonAfterMs,
    );
    if (refused) return yield* refusedFor(refused);
    yield* Effect.gen(function* () {
      const upload = yield* bucket
        .createMultipartUpload(mediaKeys(householdId, videoId).source)
        .pipe(stored);
      yield* jobs.recordMultipart(householdId, videoId, upload.uploadId);
      yield* library(householdId).createVideo({
        id: videoId,
        fileName: input.fileName,
        title: (input.title || input.fileName.replace(/\.[^.]*$/, "")).slice(0, titleMaxLength),
        contentLanguage: input.contentLanguage,
        sourceBytes: input.size,
        uploadId: upload.uploadId,
        albumKeys: input.albumKeys,
        publish: input.publish === true,
        fingerprint: input.fingerprint ?? null,
      });
    }).pipe(Effect.onError(() => jobs.forgetVideo(householdId, videoId)));
    return describe(videoId, input.size, []);
  });

  const status = Effect.fn("uploads.status")(function* (householdId: string, videoId: string) {
    const upload = yield* library(householdId).upload(videoId);
    if (!upload) return yield* new NotFound();
    return describe(videoId, upload.sourceBytes, upload.parts);
  });

  /** Stores one part. `bytes` must be exactly as long as this part should be. */
  const part = Effect.fn("uploads.part")(function* (
    householdId: string,
    videoId: string,
    partNumber: number,
    contentLength: number,
    read: Effect.Effect<Uint8Array>,
  ) {
    const upload = yield* library(householdId).upload(videoId);
    if (!upload || partNumber < 1 || partNumber > partCount(upload.sourceBytes)) {
      return yield* new NotFound();
    }
    const expected = partLength(upload.sourceBytes, partNumber);
    // Checked before reading, so an oversized body is never taken into memory.
    if (contentLength !== expected) return yield* new Conflict({ reason: "incomplete" });
    const bytes = yield* read;
    if (bytes.byteLength !== expected) return yield* new Conflict({ reason: "incomplete" });
    if (partNumber === 1 && !looksLikeVideo(bytes)) {
      yield* destroy(householdId, videoId);
      return yield* new UploadRejected({ reason: "unsupported-format" });
    }

    const key = mediaKeys(householdId, videoId).source;
    const multipart = yield* bucket.resumeMultipartUpload(key, upload.uploadId).pipe(stored);
    const sent = yield* multipart.uploadPart(partNumber, bytes).pipe(stored);
    const kept = yield* library(householdId).recordPart(videoId, partNumber, sent.etag, expected);
    if (!kept) {
      yield* abort(householdId, videoId, upload.uploadId);
      return yield* new NotFound();
    }
    yield* jobs.keepReceiving(ingest(householdId, videoId), abandonAfterMs);
  });

  /** Joins the parts and queues the video for processing. Safe to repeat. */
  const complete = Effect.fn("uploads.complete")(function* (householdId: string, videoId: string) {
    const video = yield* library(householdId).video(videoId);
    if (!video) return yield* new NotFound();
    if (video.status !== "uploading") return video;
    const upload = yield* library(householdId).upload(videoId);
    if (!upload || upload.parts.length !== partCount(upload.sourceBytes)) {
      return yield* new Conflict({ reason: "incomplete" });
    }

    const key = mediaKeys(householdId, videoId).source;
    yield* bucket.resumeMultipartUpload(key, upload.uploadId).pipe(
      Effect.flatMap((multipart) => multipart.complete([...upload.parts])),
      // A repeat after the parts were already joined: the head below decides.
      Effect.catchTag("R2Error", (error) => Effect.logWarning("complete upload", error.message)),
    );
    const joined = yield* bucket.head(key).pipe(stored);
    if (joined?.size !== upload.sourceBytes) {
      yield* destroy(householdId, videoId);
      return yield* new UploadRejected({ reason: "storage" });
    }
    yield* jobs.forgetMultipart(upload.uploadId);
    yield* jobs.queue(ingest(householdId, videoId));
    return (yield* library(householdId).startProcessing(videoId)) ?? (yield* new NotFound());
  });

  const cancel = Effect.fn("uploads.cancel")(function* (householdId: string, videoId: string) {
    const upload = yield* library(householdId).upload(videoId);
    if (!upload) return yield* new NotFound();
    yield* destroy(householdId, videoId);
  });

  /** Deletes a video from the server, once the parent has said so. */
  const remove = Effect.fn("uploads.remove")(function* (
    householdId: string,
    videoId: string,
    confirm: string | undefined,
  ) {
    const video = yield* library(householdId).video(videoId);
    if (!video) return yield* new NotFound();
    if (confirm !== "permanent") {
      const albums = yield* library(householdId).albums();
      return yield* new ConfirmationRequired({
        albums: albums
          .filter((album) => video.albumKeys.includes(album.key))
          .map((album) => ({
            key: album.key,
            labels: { ...album.labels } as Record<string, string>,
          })),
      });
    }
    yield* destroy(householdId, videoId);
    yield* Effect.logInfo("video deleted", { householdId, videoId, bytes: video.storedBytes });
  });

  /**
   * Ends the multipart uploads that nothing is going to finish: left by a
   * cancel or a failure that stopped half way, or by a video that is gone.
   * One that is still receiving is left to its own idle time.
   */
  const reconcile = Effect.fn("uploads.reconcile")(function* (before: number) {
    for (const open of yield* jobs.multipartsBefore(before)) {
      const { householdId, videoId, uploadId } = open;
      const current = yield* library(householdId).upload(videoId);
      if (current?.uploadId !== uploadId) {
        yield* abort(householdId, videoId, uploadId);
        // A store that still refuses after a day has nothing left of it.
        if (open.createdAt < Date.now() - 24 * 60 * 60_000) yield* jobs.forgetMultipart(uploadId);
        yield* Effect.logInfo("stale multipart upload aborted", { householdId, videoId });
      } else {
        const state = yield* jobs.state(ingest(householdId, videoId));
        if (state === "receiving" || state === "queued" || state === "running") continue;
        // Still "uploading", but nothing is waiting for it any more.
        yield* destroy(householdId, videoId);
        yield* Effect.logInfo("unfinished upload removed", { householdId, videoId });
      }
    }
  });

  return { start, status, part, complete, cancel, remove, destroy, reconcile };
};

export type Uploads = ReturnType<typeof makeUploads>;

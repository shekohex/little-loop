/**
 * The two jobs that go out to a site: looking at a link, and fetching it. What
 * comes back is only ever moved, never opened here; the decoder does that.
 */
import { statfs } from "node:fs/promises";
import { join } from "node:path";
import * as Effect from "effect/Effect";
import { importError } from "../importer/errors.ts";
import { asImportError, fetchFile, httpFor } from "../importer/net.ts";
import type { Resolved, Source } from "../importer/source.ts";
import { sources } from "../importer/sources.ts";
import { log } from "../log.ts";
import type { Job } from "../protocol.ts";
import type { Handoff } from "./handoff.ts";
import { post, putOutput } from "./server.ts";

/** A look is quick or it is not going to work. */
const probeSeconds = 90;
const maxPictureBytes = 5 * 1024 * 1024;

const resolve = Effect.fn("importer.resolve")(function* (job: Job) {
  const link = job.link;
  const source = link ? sources[link.source] : undefined;
  if (!link || !source) {
    return yield* importError("unsupported-link", `no source ${link?.source}`);
  }
  const found = yield* source.resolve(link.ref, httpFor(source.hosts));
  const { maxBytes, maxDurationSeconds } = job.limits;
  if (found.durationSeconds && found.durationSeconds > maxDurationSeconds) {
    return yield* importError("too-long", `${Math.round(found.durationSeconds)} seconds`);
  }
  if (found.sizeBytes && found.sizeBytes > maxBytes && found.media.length === 1) {
    return yield* importError("too-large", `${found.sizeBytes} bytes, over ${maxBytes}`);
  }
  log("link resolved", {
    video: job.videoId,
    source: link.source,
    provider: found.provider,
    seconds: found.durationSeconds,
    bytes: found.sizeBytes,
    // Hosts only: the addresses themselves carry signatures.
    host: URL.parse(found.media[0]?.url ?? "")?.host,
  });
  return { found, source };
});

const report = (found: Resolved, bytes: number | null) => ({
  found: {
    title: found.title,
    durationMs: found.durationSeconds ? Math.round(found.durationSeconds * 1000) : null,
    canonicalUrl: found.canonicalUrl,
    provider: found.provider,
    sizeBytes: bytes,
  },
});

/** The site's picture, re-encoded by the decoder. The link works without it. */
const preview = (job: Job, found: Resolved, source: Source, directory: string, handoff: Handoff) =>
  Effect.tryPromise({
    try: async (signal) => {
      if (!found.thumbnailUrl) return;
      const picture = join(directory, "picture");
      await fetchFile(
        { url: found.thumbnailUrl, headers: {} },
        source.hosts,
        picture,
        maxPictureBytes,
        signal,
        () => {},
      );
      const result = await handoff.run("image", picture, directory, job.limits, signal);
      if (!result.ok) return;
      await putOutput(job, "preview.jpg", join(directory, "thumbnail.jpg"), "image/jpeg");
    },
    catch: asImportError,
  }).pipe(
    Effect.catchTag("ImportError", (error) =>
      Effect.sync(() => log("no preview picture", { video: job.videoId, detail: error.detail })),
    ),
  );

export const probe = (job: Job, directory: string, handoff: Handoff) =>
  Effect.gen(function* () {
    const { found, source } = yield* resolve(job);
    yield* preview(job, found, source, directory, handoff);
    yield* Effect.promise(() => post(job, "complete", report(found, found.sizeBytes)));
  }).pipe(
    Effect.timeoutOrElse({
      duration: `${Math.min(probeSeconds, job.limits.wallSeconds)} seconds`,
      orElse: () => Effect.fail(importError("timeout", "the look took too long")),
    }),
  );

/** Downloads the best file that fits, into `directory`. */
const fetchMedia = Effect.fn("importer.fetch")(function* (
  job: Job,
  found: Resolved,
  source: Source,
  file: string,
  progress: (fraction: number) => void,
) {
  const free = yield* Effect.promise(() => statfs(file.slice(0, file.lastIndexOf("/"))));
  // The file, the converted copy and some room to spare.
  const wanted = (found.sizeBytes ?? 256 * 1024 ** 2) * 3 + 256 * 1024 ** 2;
  if (free.bavail * free.bsize < wanted) {
    return yield* importError("storage", "not enough disk");
  }
  let last = importError("provider", "nothing to download");
  for (const media of found.media) {
    const attempt = yield* Effect.tryPromise({
      try: (signal) => fetchFile(media, source.hosts, file, job.limits.maxBytes, signal, progress),
      catch: asImportError,
    }).pipe(Effect.result);
    if (attempt._tag === "Success") return attempt.success;
    last = attempt.failure;
    if (last.failure !== "too-large") break;
  }
  return yield* last;
});

export const download = (job: Job, directory: string, progress: (fraction: number) => void) =>
  Effect.gen(function* () {
    // Asked again, because a site's file addresses expire.
    const { found, source } = yield* resolve(job);
    const file = join(directory, "source");
    const bytes = yield* fetchMedia(job, found, source, file, progress);
    log("downloaded", { video: job.videoId, bytes });
    yield* Effect.tryPromise({
      try: () => putOutput(job, "source", file, "application/octet-stream"),
      catch: (error) => importError("storage", String((error as Error).message)),
    });
    yield* Effect.promise(() => post(job, "complete", report(found, bytes)));
  }).pipe(
    Effect.timeoutOrElse({
      duration: `${job.limits.wallSeconds} seconds`,
      orElse: () => Effect.fail(importError("timeout", "the download took too long")),
    }),
  );

/**
 * The two jobs that go out to a site: looking at a link, and fetching it. What
 * comes back is only ever moved here, never opened; the decoder does that.
 */
import { stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import * as Effect from "effect/Effect";
import { cascade } from "../importer/cascade.ts";
import { importError } from "../importer/errors.ts";
import { segments } from "../importer/hls.ts";
import { asImportError, type Download, fetchFile, type Http, httpFor } from "../importer/net.ts";
import type { Found, Media, Source } from "../importer/source.ts";
import type { makeSources } from "../importer/sources.ts";
import { log } from "../log.ts";
import type { Job } from "../protocol.ts";
import type { Handoff } from "./handoff.ts";
import { post, putOutput } from "./server.ts";

/** A look is quick or it is not going to work. */
const probeSeconds = 90;
const maxPictureBytes = 5 * 1024 * 1024;

export interface Tools {
  readonly handoff: Handoff;
  readonly sources: ReturnType<typeof makeSources>;
}

const plan = (job: Job, tools: Tools) =>
  Effect.gen(function* () {
    const link = job.link;
    const source = yield* Effect.try({
      try: () => (link ? tools.sources(link.source, job.settings) : undefined),
      catch: asImportError,
    });
    if (!link || !source) {
      return yield* importError("unsupported-link", `no source ${link?.source}`);
    }
    const http = httpFor(source.hosts);
    return { source, http, steps: yield* source.plan(link.ref, http, job.limits) };
  });

/** What can be refused from the description alone. */
const withinLimits = (job: Job, found: Found) =>
  Effect.gen(function* () {
    const { maxBytes, maxDurationSeconds } = job.limits;
    if (found.durationSeconds && found.durationSeconds > maxDurationSeconds) {
      return yield* importError("too-long", `${Math.round(found.durationSeconds)} seconds`);
    }
    if (found.media.bytes && found.media.bytes > maxBytes) {
      return yield* importError("too-large", `${found.media.bytes} bytes, over ${maxBytes}`);
    }
  });

const report = (found: Found, provider: string, bytes: number | null) => ({
  found: {
    title: found.title,
    durationMs: found.durationSeconds ? Math.round(found.durationSeconds * 1000) : null,
    canonicalUrl: found.canonicalUrl,
    provider,
    sizeBytes: bytes,
  },
});

/** The site's picture, re-encoded by the decoder. The link works without it. */
const preview = (job: Job, found: Found, source: Source, directory: string, tools: Tools) =>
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
      const result = await tools.handoff.run(
        "image",
        { source: picture },
        directory,
        job.limits,
        signal,
      );
      if (!result.ok) return;
      await putOutput(job, "preview.jpg", join(directory, "thumbnail.jpg"), "image/jpeg");
    },
    catch: asImportError,
  }).pipe(
    Effect.catchTag("ImportError", (error) =>
      Effect.sync(() => log("no preview picture", { video: job.videoId, detail: error.detail })),
    ),
  );

export const probe = (job: Job, directory: string, tools: Tools) =>
  Effect.gen(function* () {
    const { source, steps } = yield* plan(job, tools);
    const { found, provider } = yield* cascade(steps, (entry) => withinLimits(job, entry), {
      video: job.videoId,
    });
    yield* preview(job, found, source, directory, tools);
    yield* Effect.promise(() => post(job, "complete", report(found, provider, found.media.bytes)));
  }).pipe(
    Effect.timeoutOrElse({
      duration: `${Math.min(probeSeconds, job.limits.wallSeconds)} seconds`,
      orElse: () => Effect.fail(importError("timeout", "the look took too long")),
    }),
  );

/** One file, never past `maxBytes`. */
const get = (
  media: Download,
  source: Source,
  path: string,
  maxBytes: number,
  progress: (fraction: number) => void,
  append = false,
) =>
  Effect.tryPromise({
    try: (signal) => fetchFile(media, source.hosts, path, maxBytes, signal, progress, append),
    catch: asImportError,
  });

/** The segments of one playlist, joined into one file. */
const getPlaylist = (
  address: string,
  headers: Record<string, string>,
  source: Source,
  http: Http,
  path: string,
  maxBytes: number,
  progress: (fraction: number) => void,
) =>
  Effect.gen(function* () {
    const playlist = yield* http.page(address, { headers });
    if (playlist.status !== 200) {
      return yield* importError("provider", `playlist answered ${playlist.status}`);
    }
    const parts = yield* Effect.try({
      try: () => segments(playlist.text, address),
      catch: asImportError,
    });
    let total = 0;
    for (const [index, url] of parts.entries()) {
      total += yield* get({ url, headers }, source, path, maxBytes - total, () => {}, index > 0);
      progress((index + 1) / parts.length);
    }
    return total;
  });

/** Downloads everything `media` is made of and returns the one file it becomes. */
const fetchMedia = (
  job: Job,
  media: Media,
  source: Source,
  http: Http,
  directory: string,
  tools: Tools,
  progress: (fraction: number) => void,
) =>
  Effect.gen(function* () {
    const free = yield* Effect.promise(() => statfs(directory));
    // The files, the joined one, the converted copy and room to spare.
    const wanted = (media.bytes ?? 256 * 1024 ** 2) * 3 + 256 * 1024 ** 2;
    if (free.bavail * free.bsize < wanted) {
      return yield* importError("storage", "not enough disk");
    }
    const { maxBytes } = job.limits;
    if (media.kind === "file") {
      const path = join(directory, "source");
      yield* get(media.file, source, path, maxBytes, progress);
      return path;
    }

    const video = join(directory, "video-part");
    const audio = join(directory, "audio-part");
    const first = (fraction: number) => progress(fraction * 0.85);
    const second = (fraction: number) => progress(0.85 + fraction * 0.15);
    let inputs: Record<string, string> = { video, audio };
    if (media.kind === "pair") {
      const bytes = yield* get(media.video, source, video, maxBytes, first);
      yield* get(media.audio, source, audio, maxBytes - bytes, second);
    } else {
      const bytes = yield* getPlaylist(
        media.video,
        media.headers,
        source,
        http,
        video,
        maxBytes,
        media.audio ? first : progress,
      );
      if (media.audio) {
        yield* getPlaylist(
          media.audio,
          media.headers,
          source,
          http,
          audio,
          maxBytes - bytes,
          second,
        );
      } else {
        inputs = { video };
      }
    }
    const joined = yield* Effect.tryPromise({
      try: (signal) => tools.handoff.run("mux", inputs, directory, job.limits, signal),
      catch: asImportError,
    });
    if (!joined.ok) return yield* importError("format", `joining failed: ${joined.detail}`);
    log("joined", { video: job.videoId, note: joined.note });
    return join(directory, "muxed.mp4");
  });

export const download = (
  job: Job,
  directory: string,
  tools: Tools,
  progress: (fraction: number) => void,
) =>
  Effect.gen(function* () {
    // Asked again, because a site's file addresses expire.
    const { source, http, steps } = yield* plan(job, tools);
    const { found, provider, value } = yield* cascade(
      steps,
      (entry) =>
        Effect.andThen(
          withinLimits(job, entry),
          fetchMedia(job, entry.media, source, http, directory, tools, progress),
        ),
      { video: job.videoId },
    );
    const { size } = yield* Effect.promise(() => stat(value));
    if (size > job.limits.maxBytes) {
      return yield* importError("too-large", `${size} bytes, over ${job.limits.maxBytes}`);
    }
    log("downloaded", { video: job.videoId, provider, bytes: size });
    yield* Effect.tryPromise({
      try: () => putOutput(job, "source", value, "application/octet-stream"),
      catch: (error) => importError("storage", String((error as Error).message)),
    });
    yield* Effect.promise(() => post(job, "complete", report(found, provider, size)));
  }).pipe(
    Effect.timeoutOrElse({
      duration: `${job.limits.wallSeconds} seconds`,
      orElse: () => Effect.fail(importError("timeout", "the download took too long")),
    }),
  );

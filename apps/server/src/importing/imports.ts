/**
 * Links in, drafts out. A parent's request is checked and recorded here; the
 * media processor does the looking and fetching; and only a video that was
 * processed successfully is copied into the library.
 */
import {
  Conflict,
  type ContentLanguage,
  type Import,
  type NoRoom,
  NotFound,
  TooManyImports,
  type TooManyUploads,
  titleMaxLength,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import type { JobKey } from "../jobs/repository.ts";
import type { Refusal } from "../jobs/room.ts";
import type { ProcessedMedia } from "../library/videos.ts";
import type { MediaBackend } from "../media/backend.ts";
import { mediaKeys, stagingKeys } from "../media/keys.ts";
import { refusedFor } from "../media/refusals.ts";
import { readLink } from "./link.ts";
import { type ImportRow, toImport } from "./repository.ts";

const siteNames = {
  youtube: "YouTube",
  instagram: "Instagram",
  facebook: "Facebook",
  direct: "Link",
} as const;

/** A title for the library: the post's first line, or just where it came from. */
const titleFor = (record: ImportRow) => {
  const line = record.title?.split("\n")[0]?.trim() ?? "";
  const cut = line.length <= titleMaxLength ? line : line.slice(0, titleMaxLength - 1);
  return cut.trim() || siteNames[record.source ?? "direct"];
};

export const makeImports = (backend: MediaBackend, devHosts: ReadonlyArray<string>) => {
  const { bucket, library, jobs } = backend;

  const remove = (keys: string | string[]) => bucket.delete(keys).pipe(Effect.orDie);

  /** Fails and forgets what has waited too long, and removes its files. */
  const sweep = Effect.fn("imports.sweep")(function* () {
    for (const { householdId, id } of yield* jobs.sweepImports()) {
      yield* remove(stagingKeys(householdId, id).work);
      yield* Effect.logInfo("stale import cleared", { householdId, id });
    }
  });

  const list = Effect.fn("imports.list")(function* (householdId: string) {
    yield* sweep();
    return (yield* jobs.imports(householdId)).map(toImport);
  });

  const read = Effect.fn("imports.read")(function* (householdId: string, id: string) {
    const record = yield* jobs.findImport(householdId, id);
    return record ? toImport(record) : yield* new NotFound();
  });

  const answer = (
    result: ImportRow | Refusal | "not-found" | "not-ready" | "busy" | "too-many-checks",
  ): Effect.Effect<Import, NotFound | Conflict | TooManyImports | NoRoom | TooManyUploads> => {
    if (typeof result !== "string") return Effect.succeed(toImport(result));
    if (result === "not-found") return Effect.fail(new NotFound());
    if (result === "not-ready") return Effect.fail(new Conflict({ reason: "not-ready" }));
    if (result === "busy" || result === "too-many-checks") {
      return Effect.fail(new TooManyImports({ reason: result }));
    }
    return Effect.fail(refusedFor(result));
  };

  const used = (householdId: string) =>
    Effect.map(library(householdId).overview(), (counts) => counts.storageBytes);

  const create = Effect.fn("imports.create")(function* (
    householdId: string,
    url: string,
    language: ContentLanguage,
  ) {
    yield* sweep();
    const link = readLink(url, devHosts);
    const result = yield* jobs.createImport(householdId, link, language, yield* used(householdId));
    if (result === "too-many-checks") return yield* new TooManyImports({ reason: result });
    if (typeof result === "string") return yield* refusedFor(result);
    // The category, never the address.
    yield* Effect.logInfo("link added", {
      householdId,
      id: result.id,
      source: result.source,
      state: result.state,
      failure: result.failure,
    });
    return toImport(result);
  });

  const start = (householdId: string, id: string) =>
    used(householdId).pipe(
      Effect.flatMap((bytes) => jobs.startImport(householdId, id, bytes)),
      Effect.flatMap(answer),
    );

  const retry = (householdId: string, id: string) =>
    used(householdId).pipe(
      Effect.flatMap((bytes) => jobs.retryImport(householdId, id, bytes)),
      Effect.flatMap(answer),
    );

  const discard = Effect.fn("imports.discard")(function* (householdId: string, id: string) {
    if (!(yield* jobs.discardImport(householdId, id))) return yield* new NotFound();
    yield* remove(stagingKeys(householdId, id).all);
  });

  /** Copies without holding the file in memory. */
  const copy = Effect.fn("imports.copy")(function* (from: string, to: string) {
    const object = yield* bucket.get(from).pipe(Effect.orDie);
    if (!object?.readable) return 0;
    const fixed = new FixedLengthStream(object.size);
    // A failure here fails the `put` below, which reports it.
    void object.readable
      .pipeTo(fixed.writable as unknown as WritableStream<Uint8Array>)
      .catch(() => {});
    yield* bucket.put(to, fixed.readable as unknown as ReadableStream).pipe(Effect.orDie);
    return object.size;
  });

  /**
   * The processed video becomes a private draft. Safe to repeat: the same keys
   * and the same video id every time. `false` if the staged files are missing.
   */
  const promote = Effect.fn("imports.promote")(function* (
    key: JobKey,
    token: string,
    media: Omit<ProcessedMedia, "storedBytes">,
  ) {
    const { householdId, videoId } = key;
    const record = yield* jobs.findImport(householdId, videoId);
    if (!record) return false;
    const staged = stagingKeys(householdId, videoId);
    const final = mediaKeys(householdId, videoId);
    const video = yield* copy(staged.video, final.video);
    const thumbnail = yield* copy(staged.thumbnail, final.thumbnail);
    if (video === 0 || thumbnail === 0) return false;
    yield* library(householdId).createImported({
      id: videoId,
      fileName: `${record.source}-${videoId}.mp4`,
      title: titleFor(record),
      contentLanguage: record.content_language,
      sourceBytes: record.size_bytes ?? video,
      media: { ...media, storedBytes: video + thumbnail },
    });
    // Discarded meanwhile: the draft nobody wants goes again.
    if (!(yield* jobs.imported(key, token))) {
      yield* library(householdId).removeVideo(videoId);
      yield* remove(final.all);
    }
    yield* remove(staged.all);
    yield* Effect.logInfo("import saved as draft", {
      householdId,
      id: videoId,
      bytes: video + thumbnail,
    });
    return true;
  });

  return { list, read, create, start, retry, discard, promote, sweep };
};

export type Imports = ReturnType<typeof makeImports>;

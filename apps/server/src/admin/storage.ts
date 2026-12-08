/**
 * What the media bucket holds, and which of it nothing accounts for. Orphans are
 * removed when the administrator picks them, each checked again just before it
 * goes; only temporary files are cleared on their own.
 */
import type { OrphanObject, OrphanReport } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import type { MediaBackend } from "../media/backend.ts";
import { mediaKeys } from "../media/keys.ts";

export interface StoredObject {
  readonly key: string;
  readonly householdId: string;
  readonly area: OrphanObject["area"];
  readonly id: string;
  readonly name: string;
  readonly bytes: number;
  readonly storedAt: number;
}

const parse = (key: string, bytes: number, storedAt: number): StoredObject => {
  const [householdId = "", folder, id = "", name = "", extra] = key.split("/");
  // Sprite packs are the server's own: the dashboard's Sprites page removes them.
  const area =
    extra === undefined && name && (folder === "videos" || folder === "imports")
      ? folder === "videos"
        ? "video"
        : "import"
      : "other";
  return { key, householdId, area, id, name, bytes, storedAt };
};

/** Statuses of a video whose finished files belong to it. */
const ready: ReadonlyArray<string> = ["draft", "published", "hidden"];

export const makeStorage = (backend: MediaBackend, graceSeconds: number) => {
  const { bucket, library, jobs } = backend;

  const all = Effect.fn("storage.all")(function* () {
    const objects: StoredObject[] = [];
    let cursor: string | undefined;
    do {
      const page = yield* bucket.list(cursor ? { cursor } : {}).pipe(Effect.orDie);
      for (const object of page.objects) {
        objects.push(parse(object.key, object.size, object.uploaded.getTime()));
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return objects;
  });

  /** Whether a video, an upload or an import still needs this file. */
  const wanted = Effect.fn("storage.wanted")(function* (object: StoredObject) {
    const { householdId, id, name, area } = object;
    if (area === "other") return false;
    // Work in hand may be writing any of them.
    if (yield* jobs.unfinished(householdId, id)) return true;
    if (area === "import") {
      const record = yield* jobs.findImport(householdId, id);
      if (!record || record.state === "draft") return false;
      if (name === "preview.jpg") return record.has_preview === 1;
      return record.state !== "failed" && record.state !== "ready";
    }
    const video = yield* library(householdId).video(id);
    if (!video || video.status === "failed") return false;
    if (name === "source" || name.startsWith("image-upload")) return !ready.includes(video.status);
    if (name.startsWith("custom-thumbnail")) {
      if (!video.customThumbnail) return false;
      const generation = yield* library(householdId).thumbnailGeneration(id);
      return object.key === mediaKeys(householdId, id).picture(generation);
    }
    return true;
  });

  const orphans = Effect.fn("storage.orphans")(function* (households: ReadonlySet<string>) {
    const old = Date.now() - graceSeconds * 1000;
    const found: OrphanObject[] = [];
    for (const object of yield* all()) {
      if (object.storedAt > old) continue;
      // An upload nobody finished is left over; kept atlases are not.
      if (object.key.startsWith("sprites/atlas/")) continue;
      // An unknown household has no library to ask, and none is made for it.
      if (households.has(object.householdId) && (yield* wanted(object))) continue;
      const { key, householdId, bytes, storedAt, area } = object;
      found.push({ key, householdId, bytes, storedAt, area });
    }
    return {
      objects: found,
      totalBytes: found.reduce((total, object) => total + object.bytes, 0),
      graceSeconds,
    } satisfies OrphanReport;
  });

  const removeOrphans = Effect.fn("storage.removeOrphans")(function* (
    households: ReadonlySet<string>,
    keys: ReadonlyArray<string>,
  ) {
    const asked = new Set(keys);
    const gone = (yield* orphans(households)).objects.filter((object) => asked.has(object.key));
    // R2 takes at most a thousand keys at a time.
    for (let start = 0; start < gone.length; start += 1000) {
      const batch = gone.slice(start, start + 1000).map((object) => object.key);
      yield* bucket.delete(batch).pipe(Effect.orDie);
    }
    return {
      removed: gone.length,
      bytes: gone.reduce((total, object) => total + object.bytes, 0),
    };
  });

  /**
   * Files that only ever exist while something is being worked on: an import's
   * staging area, a picture on its way to a thumbnail, a chosen picture that
   * was overtaken, a sprite pack being checked. Left behind, they are removed
   * without anyone asking. A video and its own pictures never are: those wait
   * for an administrator.
   */
  const sweepTemporary = Effect.fn("storage.sweepTemporary")(function* () {
    const old = Date.now() - graceSeconds * 1000;
    const gone: string[] = [];
    for (const object of yield* all()) {
      if (object.storedAt > old) continue;
      if (object.key.startsWith("sprites/uploads/")) {
        const uploadId = object.key.split("/")[2] ?? "";
        if (!(yield* jobs.spriteUpload(uploadId))) gone.push(object.key);
      } else if (object.area === "import") {
        if (!(yield* wanted(object))) gone.push(object.key);
      } else if (object.area === "video" && object.name.startsWith("image-upload")) {
        if (!(yield* jobs.unfinished(object.householdId, object.id))) gone.push(object.key);
      } else if (object.area === "video" && object.name.startsWith("custom-thumbnail-")) {
        // A choice that was overtaken or given up on.
        if (!(yield* wanted(object))) gone.push(object.key);
      }
    }
    for (let start = 0; start < gone.length; start += 1000) {
      yield* bucket.delete(gone.slice(start, start + 1000)).pipe(Effect.orDie);
    }
    if (gone.length > 0)
      yield* Effect.logInfo("stale staged files removed", { count: gone.length });
  });

  /** Whether the object store answers at all. */
  const healthy = bucket.head("health").pipe(
    Effect.as(true),
    Effect.catchTag("R2Error", (error) =>
      Effect.as(Effect.logError("media storage not answering", error.message), false),
    ),
  );

  return { all, orphans, removeOrphans, sweepTemporary, healthy };
};

export type Storage = ReturnType<typeof makeStorage>;

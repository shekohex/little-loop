/**
 * What the media bucket holds, and which of it nothing accounts for. Orphans are
 * only ever removed when the administrator picks them, and each is checked again
 * just before it goes.
 */
import type { OrphanObject, OrphanReport } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import type { MediaBackend } from "../media/backend.ts";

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
    if (name === "source" || name === "image-upload") return !ready.includes(video.status);
    if (name === "custom-thumbnail.jpg") return video.customThumbnail;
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

  /** Whether the object store answers at all. */
  const healthy = bucket.head("health").pipe(
    Effect.as(true),
    Effect.catchTag("R2Error", (error) =>
      Effect.as(Effect.logError("media storage not answering", error.message), false),
    ),
  );

  return { all, orphans, removeOrphans, healthy };
};

export type Storage = ReturnType<typeof makeStorage>;

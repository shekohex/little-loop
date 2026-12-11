/**
 * The child device's side of a resumable send: a phone announces a file with a
 * client-chosen id, the native server appends its bytes to `<id>.part` at the
 * offset the device reports, and `complete` hands the finished file to the
 * library as a draft with that same id, so a retry at any step does the right
 * thing and never makes a second video.
 */
import type { ContentLanguage, Video } from "@littleloop/shared";
import type { LanUpload, LanUploadStart } from "@littleloop/shared/lan";
import { isVideoFileName, maxUploadBytes } from "@littleloop/shared/library";
import { Directory, File, Paths } from "expo-file-system";
import { ApiError } from "../../backend/errors.ts";
import { database } from "../../backend/local/db.ts";
import { addVideoFile, videoById } from "../../backend/local/library.ts";
import { isArriving, requireRoom } from "../../backend/local/room.ts";

const directory = new Directory(Paths.document, "library", "uploads");

export const uploadsDirectory = () => {
  directory.create({ intermediates: true, idempotent: true });
  return directory.uri;
};

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface Row {
  readonly id: string;
  readonly file_name: string;
  readonly size: number;
  readonly title: string | null;
  readonly content_language: ContentLanguage;
  readonly album_keys: string;
  readonly publish: number;
  readonly fingerprint: string | null;
  readonly completed_at: number | null;
}

/**
 * Uploads being made into videos. Taking the file in is asynchronous, so a second
 * `complete` waits for the first, and a `cancel` that comes now is too late.
 */
const completing = new Map<string, Promise<Video>>();

const find = (key: string) =>
  database().getFirstSync<Row>("select * from lan_upload where id = ?", key);

const part = (key: string) => new File(directory, `${key}.part`);
const marker = (key: string) => new File(directory, `${key}.size`);

const state = (row: Row): LanUpload => ({
  id: row.id,
  size: row.size,
  received: row.completed_at ? row.size : part(row.id).exists ? part(row.id).size : 0,
  complete: row.completed_at !== null,
});

const remove = (key: string) => {
  for (const file of [part(key), marker(key)]) {
    try {
      if (file.exists) file.delete();
    } catch {
      // Swept at the next start.
    }
  }
};

const take = async (key: string): Promise<Video> => {
  const row = find(key);
  if (!row) throw new ApiError(404);
  if (row.completed_at) return videoById(key);
  const file = part(key);
  if (!file.exists || file.size !== row.size) throw new ApiError(409, { reason: "incomplete" });
  const video = await addVideoFile(
    { uri: file.uri, name: row.file_name, size: row.size },
    {
      title: row.title ?? undefined,
      contentLanguage: row.content_language,
      albumKeys: JSON.parse(row.album_keys) as string[],
      publish: row.publish === 1,
      fingerprint: row.fingerprint ?? undefined,
    },
    key,
  );
  database().runSync("update lan_upload set completed_at = ? where id = ?", Date.now(), key);
  remove(key);
  return video;
};

export const lanUploads = {
  start: (input: LanUploadStart): LanUpload => {
    if (!id.test(input.id)) throw new ApiError(422, { reason: "invalid" });
    const existing = find(input.id);
    if (existing) return state(existing);
    if (!isVideoFileName(input.fileName)) throw new ApiError(422, { reason: "unsupported-format" });
    if (!Number.isInteger(input.size) || input.size <= 0)
      throw new ApiError(422, { reason: "damaged" });
    if (input.size > maxUploadBytes) throw new ApiError(422, { reason: "too-large" });
    // Sends that were announced and are still arriving hold their slots too.
    requireRoom(
      "videos",
      database()
        .getAllSync<{ id: string }>(
          `select id from lan_upload
           where completed_at is null and id not in (select id from video)`,
        )
        // One being made into a video is counted with the videos already.
        .filter((upload) => !isArriving(upload.id)).length,
    );
    directory.create({ intermediates: true, idempotent: true });
    database().runSync(
      `insert into lan_upload (id, file_name, size, title, content_language, album_keys, publish,
         fingerprint, created_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      input.id,
      input.fileName.slice(0, 255),
      input.size,
      input.title ?? null,
      input.contentLanguage,
      JSON.stringify(input.albumKeys),
      input.publish === true ? 1 : 0,
      input.fingerprint ?? null,
      Date.now(),
    );
    try {
      part(input.id).create({ overwrite: true });
      marker(input.id).write(String(input.size));
    } catch {
      database().runSync("delete from lan_upload where id = ?", input.id);
      remove(input.id);
      throw new ApiError(422, { reason: "storage" });
    }
    return state(find(input.id) as Row);
  },

  get: (key: string): LanUpload => {
    const row = find(key);
    if (!row) throw new ApiError(404);
    return state(row);
  },

  complete: (key: string): Promise<Video> => {
    const running = completing.get(key);
    if (running) return running;
    const run = take(key).finally(() => completing.delete(key));
    completing.set(key, run);
    return run;
  },

  cancel: (key: string) => {
    const row = find(key);
    // Becoming a video: the phone hears that from `complete`, and the file is left alone.
    if (!row || completing.has(key)) return;
    // A finished upload is a video now; deleting that is the library's to do.
    if (!row.completed_at) database().runSync("delete from lan_upload where id = ?", key);
    remove(key);
  },

  /** Unfinished sends nobody has touched for three days, and their rows. */
  sweep: () => {
    const old = Date.now() - 3 * 24 * 3600 * 1000;
    const rows = database().getAllSync<{ id: string }>(
      "select id from lan_upload where created_at < ? and completed_at is null",
      old,
    );
    for (const row of rows) lanUploads.cancel(row.id);
    database().runSync(
      "delete from lan_upload where completed_at is not null and completed_at < ?",
      old,
    );
    try {
      directory.create({ intermediates: true, idempotent: true });
      const known = new Set(
        database()
          .getAllSync<{ id: string }>("select id from lan_upload")
          .map((row) => row.id),
      );
      for (const entry of directory.list()) {
        if (entry instanceof File && !known.has(entry.name.split(".")[0] ?? "")) entry.delete();
      }
    } catch {
      // Tidying only.
    }
  },
};

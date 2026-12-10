/**
 * Getting a copied video ready on the device: its length, its size on screen and
 * the automatic picture, all read from the file with the system's own decoder
 * (`frames/`). Nothing is transcoded. A file the device cannot play is marked
 * `failed`, which the screens already explain, and its bytes are deleted.
 *
 * One video at a time: each opens a player. A video still `processing` when the
 * app was closed is picked up again at the next start.
 */
import type { MediaFailure } from "@littleloop/shared";
import { maxDurationSeconds } from "@littleloop/shared/library";
import { openFrames } from "../../frames/frames";
import { toBytes } from "./bytes.ts";
import { database } from "./db.ts";
import { autoThumbnailFile, removeVideoFiles, thumbnailFile, videoFile } from "./storage.ts";

interface Row {
  readonly id: string;
  readonly file_ext: string;
  readonly status: string;
  readonly source_bytes: number;
  readonly publish_when_ready: number;
}

const find = (id: string) =>
  database().getFirstSync<Row>(
    "select id, file_ext, status, source_bytes, publish_when_ready from video where id = ?",
    id,
  );

const fail = (row: Row, failure: MediaFailure) => {
  removeVideoFiles(row.id, row.file_ext);
  database().runSync(
    `update video set status = 'failed', failure = ?, stored_bytes = 0, updated_at = ?
     where id = ? and status = 'processing'`,
    failure,
    Date.now(),
    row.id,
  );
};

const prepare = async (id: string) => {
  const row = find(id);
  if (row?.status !== "processing") return;
  const file = videoFile(row.id, row.file_ext);
  if (!file.exists) return fail(row, "damaged");

  const frames = await openFrames({ uri: file.uri }).catch(() => null);
  if (!frames) return fail(row, "unsupported-format");
  try {
    if (frames.seconds > maxDurationSeconds) return fail(row, "too-long");
    // A fifth of the way in is usually past a title card, and always inside.
    const wanted = Math.min(frames.seconds * 0.2, Math.max(frames.seconds - 0.1, 0));
    const still =
      (await frames.at(wanted).catch(() => null)) ?? (await frames.at(0).catch(() => null));
    if (!still?.width || !still.height) return fail(row, "unsupported-format");

    // The row may have been deleted while the file was being read.
    if (find(id)?.status !== "processing") return;
    const picture = await toBytes(still.picture);
    autoThumbnailFile(id).write(picture);
    thumbnailFile(id, 1).write(picture);
    const publish = row.publish_when_ready === 1;
    database().runSync(
      `update video set status = ?, published_at = ?, failure = null, stored_bytes = ?,
         duration_ms = ?, width = ?, height = ?, updated_at = ?
       where id = ? and status = 'processing'`,
      publish ? "published" : "draft",
      publish ? Date.now() : null,
      file.size,
      Math.round(frames.seconds * 1000),
      still.width,
      still.height,
      Date.now(),
      id,
    );
  } finally {
    frames.close();
  }
};

let queue: Promise<void> = Promise.resolve();

/** Prepares `id` after the ones asked for before it. */
export const schedule = (id: string) => {
  queue = queue
    .then(() => prepare(id))
    .catch(() => {
      const row = find(id);
      if (row?.status === "processing") fail(row, "internal");
    });
};

/** Anything left half done by the app closing. */
export const resumePreparing = () => {
  const rows = database().getAllSync<{ id: string }>(
    "select id from video where status = 'processing' order by created_at",
  );
  for (const row of rows) schedule(row.id);
};

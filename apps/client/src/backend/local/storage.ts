/**
 * Where the library's files are: the app's private document directory, which no
 * other app can read and Android clears with the app. Android backup is off
 * (see `app.json`), so nothing here leaves the device.
 *
 *   library/videos/<id>.<ext>             the copy of the picked file
 *   library/thumbnails/<id>.auto.jpg      the frame taken from the video
 *   library/thumbnails/<id>.<version>.jpg the picture shown now, one file per version
 *
 * Screens never see these paths. They get `/local/...` paths from `MediaApi`,
 * which `resolve` turns back into a file address.
 */
import { Directory, File, Paths } from "expo-file-system";
import { database } from "./db.ts";

const root = new Directory(Paths.document, "library");
const videos = new Directory(root, "videos");
const thumbnails = new Directory(root, "thumbnails");

let ready = false;
export const ensureDirectories = () => {
  if (ready) return;
  for (const directory of [root, videos, thumbnails]) {
    directory.create({ intermediates: true, idempotent: true });
  }
  ready = true;
};

/** A file extension that is safe to put in a file name: letters and digits. */
export const safeExtension = (name: string, fallback = "mp4") => {
  const dot = name.lastIndexOf(".");
  const extension = dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
  return /^[a-z0-9]{1,5}$/.test(extension) ? extension : fallback;
};

export const videoFile = (id: string, extension: string) => new File(videos, `${id}.${extension}`);
export const autoThumbnailFile = (id: string) => new File(thumbnails, `${id}.auto.jpg`);
export const thumbnailFile = (id: string, version: number) =>
  new File(thumbnails, `${id}.${version}.jpg`);

export const removeFile = (file: File) => {
  try {
    if (file.exists) file.delete();
  } catch {
    // Already gone, or in use: a leftover file is harmless and is swept below.
  }
};

/** Deletes whatever files a video has. */
export const removeVideoFiles = (id: string, extension: string) => {
  removeFile(videoFile(id, extension));
  for (const file of thumbnails.list()) {
    if (file instanceof File && file.name.startsWith(`${id}.`)) removeFile(file);
  }
};

/**
 * Files no row owns: a copy that was cut short, or a delete that was. Run once at
 * start. Videos still being prepared have a row, so they stay.
 */
export const sweepOrphans = () => {
  ensureDirectories();
  const owned = new Set(
    database()
      .getAllSync<{ id: string }>("select id from video")
      .map((row) => row.id),
  );
  for (const directory of [videos, thumbnails]) {
    for (const file of directory.list()) {
      if (file instanceof File && !owned.has(file.name.split(".")[0] ?? "")) removeFile(file);
    }
  }
};

/**
 * A restored backup brings the rows but not the video files (they are too large
 * to back up). A row that was ready but has no file is shown as one that could
 * not be added, so the parent can delete it and add the clip again; albums and
 * titles survive. Run once at start.
 */
export const markMissingVideos = () => {
  ensureDirectories();
  const db = database();
  const rows = db.getAllSync<{ id: string; file_ext: string }>(
    "select id, file_ext from video where status in ('draft', 'published', 'hidden')",
  );
  for (const row of rows) {
    if (videoFile(row.id, row.file_ext).exists) continue;
    db.runSync(
      `update video set status = 'failed', failure = 'damaged', stored_bytes = 0,
         custom_thumbnail_bytes = 0, updated_at = ? where id = ?`,
      Date.now(),
      row.id,
    );
  }
};

export const videoPath = (id: string) => `/local/videos/${encodeURIComponent(id)}`;
export const thumbnailPath = (video: { id: string; thumbnailVersion: number }) =>
  `/local/thumbnails/${encodeURIComponent(video.id)}/${video.thumbnailVersion}`;

/** The file a `/local/...` path names, or `null` if it is not one of ours. */
export const resolve = (path: string): string | null => {
  const [, scope, kind, id, version] = path.split("?")[0]?.split("/") ?? [];
  if (scope !== "local" || !kind || !id) return null;
  const key = decodeURIComponent(id);
  if (kind === "videos") {
    const row = database().getFirstSync<{ file_ext: string }>(
      "select file_ext from video where id = ?",
      key,
    );
    return row ? videoFile(key, row.file_ext).uri : null;
  }
  if (kind === "thumbnails" && version) return thumbnailFile(key, Number(version)).uri;
  return null;
};

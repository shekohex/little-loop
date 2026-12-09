/**
 * Web only. Media is served `private, no-store`, so the browser keeps nothing by
 * itself. To make a swipe quick, the next clip is fetched into memory while the
 * current one plays, but only if it is small; longer ones simply stream. At most
 * the previous, current and next clips are held, and all are dropped when the
 * feed closes.
 */
import type { MediaApi } from "../backend/types.ts";

export const aheadLimitBytes = 12 * 1024 * 1024;

type Entry = { readonly abort: AbortController; url: string | null };

const entries = new Map<string, Entry>();

const drop = (path: string) => {
  const entry = entries.get(path);
  if (!entry) return;
  entry.abort.abort();
  if (entry.url) URL.revokeObjectURL(entry.url);
  entries.delete(path);
};

/** Where to play `path` from: memory if it is already here. */
export const sourceFor = (path: string) => entries.get(path)?.url ?? path;

/** Forget everything but these. */
export const keepOnly = (paths: ReadonlyArray<string>) => {
  for (const path of entries.keys()) {
    if (!paths.includes(path)) drop(path);
  }
};

export const fetchAhead = async (media: MediaApi, path: string) => {
  if (entries.has(path)) return;
  const entry: Entry = { abort: new AbortController(), url: null };
  entries.set(path, entry);
  try {
    // One request tells the size, and for a small clip brings all of it.
    const response = await media.fetch(path, {
      headers: { Range: `bytes=0-${aheadLimitBytes - 1}` },
      signal: entry.abort.signal,
    });
    const total = Number(response.headers.get("Content-Range")?.split("/")[1]);
    if (response.status !== 206 || !(total <= aheadLimitBytes)) {
      // Too big to hold. The entry stays, so it is not asked for again.
      entry.abort.abort();
      return;
    }
    const bytes = await response.blob();
    if (entries.get(path) !== entry || bytes.size !== total) return;
    entry.url = URL.createObjectURL(new Blob([bytes], { type: "video/mp4" }));
  } catch {
    // Offline or cancelled: the clip will stream when it is reached.
    if (entries.get(path) === entry) entries.delete(path);
  }
};

/**
 * Android: downloaded videos live in the app's private files, with an index that
 * also keeps the last feed, so child mode can open with no connection.
 *
 * Two kinds of copy share the store: the ones a parent downloads, and the ones a
 * child has watched. Only the second kind is ever deleted to make room.
 *
 * A file counts only once the index lists it. It is downloaded under another
 * name, checked against the server's length and then renamed, because Android
 * can leave half a file behind. Anything the index does not list is swept away.
 */
import type { ChildFeed, ChildVideo } from "@littleloop/shared";
import { Directory, File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import type { DownloadState, Downloads } from "../../downloads.ts";
import { serverOrigin } from "../auth/origin.native";
import { deviceToken } from "../credential.native";

/** Left free, so downloading never fills the device. */
const reserveBytes = 200 * 1024 * 1024;

interface Kept {
  readonly bytes: number;
  /** The address the picture came from, which changes with the picture. */
  readonly thumbnail: string | null;
  /** When last watched, for a copy kept only for that. Absent for a parent's download. */
  readonly watchedAt?: number;
}

interface Index {
  readonly householdId: string | null;
  readonly feed: ChildFeed | null;
  /** Each child's own feed, when the household has several (the one above is everything). */
  readonly feeds?: Readonly<Record<string, ChildFeed>>;
  readonly videos: Readonly<Record<string, Kept>>;
}

const empty: Index = { householdId: null, feed: null, videos: {} };

const root = () => new Directory(Paths.document, "downloads");
/** There while keeping watched videos is off. Outside `root()`, which removing everything deletes. */
const keepOff = () => new File(Paths.document, "keep-watched-off");
const videoFile = (id: string) => new File(root(), `${id}.mp4`);
const pictureFile = (id: string) => new File(root(), `${id}.jpg`);

const remove = (file: File | Directory) => {
  try {
    if (file.exists) file.delete();
  } catch {
    // Swept again at the next start.
  }
};

const ensureRoot = () => root().create({ idempotent: true, intermediates: true });

/** Drops entries whose file is gone or short, and files no entry names. */
const open = (): Index => {
  let index = empty;
  try {
    const file = new File(root(), "index.json");
    if (file.exists) index = JSON.parse(file.textSync()) as Index;
  } catch {
    // An unreadable index keeps nothing.
  }
  const videos = Object.fromEntries(
    Object.entries(index.videos).filter(([id, kept]) => videoFile(id).size === kept.bytes),
  );
  const wanted = new Set([
    "index.json",
    ...Object.keys(videos).flatMap((id) => [`${id}.mp4`, `${id}.jpg`]),
  ]);
  try {
    if (root().exists) {
      for (const entry of root().list()) if (!wanted.has(entry.name)) remove(entry);
    }
  } catch {
    // Nothing to sweep.
  }
  return { ...index, videos };
};

let index = open();
const waiting = new Set<string>();
const failed = new Set<string>();
const queue: ChildVideo[] = [];
/** Of those waiting, the ones wanted only because they were watched. */
const unasked = new Set<string>();
/** Raised by `removeAll`, so a download still running keeps nothing. */
let generation = 0;
let working = false;
let keeping = !keepOff().exists;

const listeners = new Set<() => void>();

/** The copies kept only because they were watched, least recently watched first. */
const watchedCopies = () =>
  Object.entries(index.videos)
    .flatMap(([id, kept]) =>
      kept.watchedAt === undefined ? [] : ([[id, kept.bytes, kept.watchedAt]] as const),
    )
    .sort((a, b) => a[2] - b[2]);

const snapshot = (): DownloadState => ({
  files: new Map(Object.entries(index.videos).map(([id, kept]) => [id, kept.bytes])),
  waiting: new Set(waiting),
  failed: new Set(failed),
  keeping,
});
let current = snapshot();
let offline: {
  readonly householdId: string;
  readonly childId: string | null;
  readonly feed: ChildFeed | null;
} | null = null;

const changed = () => {
  current = snapshot();
  offline = null;
  for (const listener of listeners) listener();
};

const save = (next: Index) => {
  index = next;
  ensureRoot();
  const draft = new File(root(), "index.tmp");
  remove(draft);
  draft.create();
  draft.writeSync(JSON.stringify(index));
  draft.moveSync(new File(root(), "index.json"), { overwrite: true });
};

const headers = (): Record<string, string> => ({ Authorization: `Bearer ${deviceToken() ?? ""}` });

const fetchPicture = async (video: ChildVideo) => {
  const part = new File(root(), `${video.id}.jpg.part`);
  remove(part);
  try {
    await File.downloadFileAsync(`${serverOrigin}${video.thumbnailUrl}`, part, {
      headers: headers(),
      idempotent: true,
    });
    part.moveSync(pictureFile(video.id), { overwrite: true });
    return video.thumbnailUrl;
  } catch {
    remove(new File(root(), `${video.id}.jpg.part`));
    return null;
  }
};

/**
 * Whether `bytes` more fit above the reserve, deleting watched copies if that is
 * what it takes. Nothing is deleted if even all of them would not be enough.
 */
const makeRoom = (bytes: number) => {
  let short = bytes + reserveBytes - Paths.availableDiskSpace;
  if (short <= 0) return true;
  const copies = watchedCopies();
  if (copies.reduce((sum, [, size]) => sum + size, 0) < short) return false;
  const gone: string[] = [];
  for (const [id, size] of copies) {
    if (short <= 0) break;
    gone.push(id);
    short -= size;
  }
  forget(gone);
  changed();
  return true;
};

const fetchVideo = async (video: ChildVideo, mine: number) => {
  const url = `${serverOrigin}${video.mediaUrl}`;
  // One byte tells the whole length, which the finished file must match.
  const probe = await fetch(url, {
    headers: { ...headers(), Range: "bytes=0-0" },
    credentials: "omit",
  });
  const bytes = Number(probe.headers.get("content-range")?.split("/")[1]);
  if (probe.status !== 206 || !(bytes > 0)) throw new Error(`The server answered ${probe.status}`);
  if (!makeRoom(bytes)) throw new Error("No room");

  ensureRoot();
  const partName = `${video.id}.mp4.part`;
  remove(new File(root(), partName));
  try {
    const part = new File(root(), partName);
    await File.downloadFileAsync(url, part, { headers: headers(), idempotent: true });
    if (part.size !== bytes) throw new Error("Incomplete");
    const thumbnail = await fetchPicture(video);
    // Removed, or access ended, while it was arriving.
    if (mine !== generation || !waiting.has(video.id)) return;
    part.moveSync(videoFile(video.id), { overwrite: true });
    const watched = unasked.has(video.id) ? { watchedAt: Date.now() } : {};
    save({
      ...index,
      videos: { ...index.videos, [video.id]: { bytes, thumbnail, ...watched } },
    });
  } finally {
    remove(new File(root(), partName));
  }
};

/** What a parent asked for goes before what is only being kept. */
const next = () => {
  const asked = queue.findIndex((video) => !unasked.has(video.id));
  return queue.splice(Math.max(asked, 0), 1)[0];
};

/** One at a time, so a slow connection still finishes something. */
const work = async () => {
  if (working) return;
  working = true;
  for (let video = next(); video; video = next()) {
    const mine = generation;
    try {
      if (waiting.has(video.id)) await fetchVideo(video, mine);
    } catch {
      // Nobody asked for a watched copy, so nobody is told it is not there.
      if (mine === generation && !unasked.has(video.id)) failed.add(video.id);
    }
    waiting.delete(video.id);
    unasked.delete(video.id);
    changed();
  }
  working = false;
};

const enqueue = (video: ChildVideo) => {
  failed.delete(video.id);
  waiting.add(video.id);
  queue.push(video);
};

const forget = (ids: ReadonlyArray<string>) => {
  for (const id of ids) {
    waiting.delete(id);
    unasked.delete(id);
    failed.delete(id);
    remove(videoFile(id));
    remove(pictureFile(id));
  }
  const videos = Object.fromEntries(
    Object.entries(index.videos).filter(([id]) => !ids.includes(id)),
  );
  save({ ...index, videos });
};

const removeAll = () => {
  generation += 1;
  queue.length = 0;
  waiting.clear();
  unasked.clear();
  failed.clear();
  remove(root());
  index = empty;
  changed();
};

const onDevice = (feed: ChildFeed): ChildFeed | null => {
  const here = (video: ChildVideo) => index.videos[video.id] !== undefined;
  const allVideos = feed.allVideos.filter(here);
  if (allVideos.length === 0) return null;
  return {
    allVideos,
    albums: feed.albums
      .map((album) => ({ ...album, videos: album.videos.filter(here) }))
      .filter((album) => album.videos.length > 0),
  };
};

export const downloads: Downloads = {
  supported: true,
  subscribe: (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  state: () => current,
  add: (videos) => {
    const kept = { ...index.videos };
    for (const video of videos) {
      // Chosen now, so it no longer makes way for others.
      unasked.delete(video.id);
      const copy = kept[video.id];
      if (copy) kept[video.id] = { bytes: copy.bytes, thumbnail: copy.thumbnail };
      else if (!waiting.has(video.id)) enqueue(video);
    }
    save({ ...index, videos: kept });
    changed();
    void work();
  },
  keepWatched: (video) => {
    const copy = index.videos[video.id];
    if (copy) {
      if (copy.watchedAt === undefined) return;
      const seen = { ...copy, watchedAt: Date.now() };
      save({ ...index, videos: { ...index.videos, [video.id]: seen } });
      return;
    }
    // No feed has been heard yet, so there is nowhere to file it.
    if (!keeping || index.householdId === null || waiting.has(video.id)) return;
    unasked.add(video.id);
    enqueue(video);
    changed();
    void work();
  },
  setKeeping: (on) => {
    keeping = on;
    if (on) remove(keepOff());
    else {
      keepOff().create({ overwrite: true });
      // Not kept yet, so not to be: the one arriving now is dropped when it has.
      for (const id of unasked) waiting.delete(id);
      queue.splice(0, queue.length, ...queue.filter((video) => !unasked.has(video.id)));
      unasked.clear();
    }
    changed();
  },
  remove: (ids) => {
    forget(ids);
    changed();
  },
  removeAll,
  reconcile: (householdId, feed, child, hidden) => {
    if (index.householdId !== null && index.householdId !== householdId) removeAll();
    // What may stay is what the household still offers to anyone.
    const whole = child?.everything ?? feed;
    const allowed = new Map(whole.allVideos.map((video) => [video.id, video]));
    // Of the hidden ones, a parent's finished download stays: only what is kept for
    // having been watched, or still on its way, goes.
    const dropped = (id: string) =>
      hidden?.has(id) && (waiting.has(id) || index.videos[id]?.watchedAt !== undefined);
    const gone = [...Object.keys(index.videos), ...waiting].filter(
      (id) => !allowed.has(id) || dropped(id),
    );
    forget(gone);
    save({
      ...index,
      householdId,
      feed: whole,
      feeds: child ? { ...index.feeds, [child.childId]: feed } : index.feeds,
    });
    changed();
    // Pictures the parent changed since they were downloaded.
    for (const [id, kept] of Object.entries(index.videos)) {
      const video = allowed.get(id);
      if (!video || kept.thumbnail === video.thumbnailUrl) continue;
      const mine = generation;
      void fetchPicture(video).then((thumbnail) => {
        const now = index.videos[id];
        if (!thumbnail || !now || mine !== generation) return;
        save({ ...index, videos: { ...index.videos, [id]: { ...now, thumbnail } } });
        changed();
      });
    }
  },
  heard: (householdId) => (index.householdId === householdId ? index.feed : null),
  offlineFeed: (householdId, childId = null) => {
    if (offline?.householdId !== householdId || offline.childId !== childId) {
      // A child with no feed of their own kept sees what they last saw: nothing.
      const kept = childId ? index.feeds?.[childId] : index.feed;
      const feed = index.householdId === householdId && kept ? onDevice(kept) : null;
      offline = { householdId, childId, feed };
    }
    return offline.feed;
  },
  freeBytes: () => Paths.availableDiskSpace,
  clearCache: async () => {
    // Watched copies are a cache too, the ones still arriving included.
    forget([...watchedCopies().map(([id]) => id), ...unasked]);
    changed();
    await Image.clearMemoryCache();
    await Image.clearDiskCache();
    for (const entry of Paths.cache.list()) remove(entry);
  },
};

/** The downloaded copy behind a child media address, if there is one. */
export const localMedia = (path: string) => {
  const [, id, picture] = /^\/api\/child\/media\/([\w-]+)(\/thumbnail)?/.exec(path) ?? [];
  const kept = id ? index.videos[id] : undefined;
  if (!id || !kept) return null;
  if (!picture) return videoFile(id).uri;
  return kept.thumbnail ? pictureFile(id).uri : null;
};

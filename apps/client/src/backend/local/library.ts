/**
 * The household's library on the device: videos, albums and who is in which.
 * The same rules as the server's (`apps/server/src/library/`), over SQLite, so
 * both return the same `@littleloop/shared` shapes and the screens cannot tell.
 * Refusals are `ApiError`s with the status the server would have used.
 */
import type {
  AlbumDetail,
  AlbumInput,
  AlbumSummary,
  ChildFeed,
  ChildVideo,
  ContentLanguage,
  LocalizedText,
  Overview,
  Video,
  VideoDetails,
  VideoStatus,
} from "@littleloop/shared";
import { albumTitleMaxLength, maxThumbnailBytes, titleMaxLength } from "@littleloop/shared/library";
import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import { takeFile } from "../../media/takeFile.ts";
import { ApiError } from "../errors.ts";
import type { Bytes, DeviceFile, LibraryApi } from "../types.ts";
import { toBytes } from "./bytes.ts";
import { database } from "./db.ts";
import { schedule } from "./prepare.ts";
import { holdVideoSlot, requireRoom } from "./room.ts";
import {
  autoThumbnailFile,
  ensureDirectories,
  removeFile,
  removeVideoFiles,
  safeExtension,
  thumbnailFile,
  thumbnailPath,
  videoFile,
  videoPath,
} from "./storage.ts";

interface VideoRow {
  readonly id: string;
  readonly file_name: string;
  readonly file_ext: string;
  readonly title: string;
  readonly description: string | null;
  readonly title_ar: string | null;
  readonly title_en: string | null;
  readonly description_ar: string | null;
  readonly description_en: string | null;
  readonly content_language: ContentLanguage;
  readonly status: VideoStatus;
  readonly failure: Video["failure"];
  readonly source_bytes: number;
  readonly stored_bytes: number;
  readonly thumbnail_version: number;
  readonly custom_thumbnail_bytes: number;
  readonly duration_ms: number | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly created_at: number;
  readonly updated_at: number;
  readonly published_at: number | null;
  readonly publish_when_ready: number;
}

interface AlbumRow {
  readonly id: string;
  readonly artwork: string;
  readonly label_ar: string | null;
  readonly label_en: string | null;
  readonly video_count: number;
  readonly published_count: number;
}

const localized = (ar: string | null, en: string | null): LocalizedText => ({
  ...(ar === null ? {} : { "ar-EG": ar }),
  ...(en === null ? {} : { en }),
});

const toVideo = (row: VideoRow, albumKeys: ReadonlyArray<string>): Video => ({
  id: row.id,
  title: row.title,
  description: row.description,
  titles: localized(row.title_ar, row.title_en),
  descriptions: localized(row.description_ar, row.description_en),
  contentLanguage: row.content_language,
  status: row.status,
  failure: row.failure,
  storedBytes: row.stored_bytes + row.custom_thumbnail_bytes,
  thumbnailVersion: row.thumbnail_version,
  customThumbnail: row.custom_thumbnail_bytes > 0,
  sourceBytes: row.source_bytes,
  durationMs: row.duration_ms,
  width: row.width,
  height: row.height,
  albumKeys,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  publishedAt: row.published_at,
  publishWhenReady: row.publish_when_ready === 1,
});

const toSummary = (row: AlbumRow): AlbumSummary => ({
  key: row.id,
  artwork: row.artwork,
  labels: localized(row.label_ar, row.label_en),
  videoCount: row.video_count,
  publishedCount: row.published_count,
});

const notFound = () => new ApiError(404);
const conflict = (reason: string) => new ApiError(409, { reason });

/** An empty translation is stored as none. */
const orNull = (value: string | null | undefined) => (value ? value : null);

const albumKeysByVideo = () => {
  const rows = database().getAllSync<{ video_id: string; album_id: string }>(
    `select m.video_id, m.album_id from album_video m
     join album a on a.id = m.album_id order by a.position, a.created_at`,
  );
  const keys = new Map<string, string[]>();
  for (const row of rows) {
    const list = keys.get(row.video_id);
    if (list) list.push(row.album_id);
    else keys.set(row.video_id, [row.album_id]);
  }
  return keys;
};

const findRow = (id: string) =>
  database().getFirstSync<VideoRow>("select * from video where id = ?", id);

const findVideo = (id: string) => {
  const row = findRow(id);
  return row ? toVideo(row, albumKeysByVideo().get(id) ?? []) : null;
};

const must = <T>(value: T | null): T => {
  if (value === null) throw notFound();
  return value;
};

const mustFind = (id: string) => must(findVideo(id));

const listAlbums = () =>
  database()
    .getAllSync<AlbumRow>(
      `select a.id, a.artwork, a.label_ar, a.label_en,
         count(v.id) as video_count,
         count(case when v.status = 'published' then 1 end) as published_count
       from album a
       left join album_video m on m.album_id = a.id
       left join video v on v.id = m.video_id
       group by a.id order by a.position, a.created_at`,
    )
    .map(toSummary);

const findAlbum = (key: string) => listAlbums().find((album) => album.key === key) ?? null;

const albumDetail = (key: string): AlbumDetail => {
  const album = findAlbum(key);
  if (!album) throw notFound();
  const rows = database().getAllSync<VideoRow>(
    `select v.* from album_video m join video v on v.id = m.video_id
     where m.album_id = ? order by m.position`,
    key,
  );
  const keys = albumKeysByVideo();
  return { album, videos: rows.map((row) => toVideo(row, keys.get(row.id) ?? [])) };
};

/** Puts a video in exactly these albums. New ones get it at the end. */
const setVideoAlbums = (videoId: string, keys: ReadonlyArray<string>) => {
  const db = database();
  const albums = db.getAllSync<{ id: string }>("select id from album").map((row) => row.id);
  const current = db
    .getAllSync<{ album_id: string }>(
      "select album_id from album_video where video_id = ?",
      videoId,
    )
    .map((row) => row.album_id);
  const wanted = new Set(albums.filter((id) => keys.includes(id)));
  for (const albumId of current) {
    if (wanted.delete(albumId)) continue;
    db.runSync("delete from album_video where video_id = ? and album_id = ?", videoId, albumId);
  }
  for (const albumId of wanted) {
    db.runSync(
      `insert into album_video (album_id, video_id, position)
       select ?, ?, coalesce(max(position), 0) + 1 from album_video where album_id = ?`,
      albumId,
      videoId,
      albumId,
    );
  }
};

const albumLabels = (input: AlbumInput) => ({
  arabic: input.labels["ar-EG"]?.trim().slice(0, albumTitleMaxLength) || null,
  english: input.labels.en?.trim().slice(0, albumTitleMaxLength) || null,
});

/** The statuses of a video that has been processed and can be shown. */
const ready: ReadonlyArray<VideoStatus> = ["draft", "published", "hidden"];

const transition = (id: string, to: "draft" | "hidden", from: ReadonlyArray<VideoStatus>) => {
  const row = findRow(id);
  if (!row) throw notFound();
  // Asking twice is fine.
  if (row.status !== to) {
    if (!from.includes(row.status)) throw conflict("not-ready");
    database().runSync(
      "update video set status = ?, updated_at = ?, published_at = ? where id = ?",
      to,
      Date.now(),
      to === "draft" ? null : row.published_at,
      id,
    );
  }
  return mustFind(id);
};

const toChildVideo = (row: VideoRow): ChildVideo => ({
  id: row.id,
  title: row.title,
  description: row.description,
  titles: localized(row.title_ar, row.title_en),
  descriptions: localized(row.description_ar, row.description_en),
  contentLanguage: row.content_language,
  durationMs: row.duration_ms ?? 0,
  width: row.width ?? 0,
  height: row.height ?? 0,
  mediaUrl: videoPath(row.id),
  thumbnailUrl: thumbnailPath({ id: row.id, thumbnailVersion: row.thumbnail_version }),
});

/** Albums limited to some children: `albumKey → childIds`. The others are for everyone. */
const audience = (): Record<string, string[]> => {
  const db = database();
  const restricted: Record<string, string[]> = {};
  for (const row of db.getAllSync<{ id: string }>("select id from album where restricted = 1")) {
    restricted[row.id] = [];
  }
  for (const row of db.getAllSync<{ album_id: string; child_id: string }>(
    "select album_id, child_id from album_child",
  )) {
    restricted[row.album_id]?.push(row.child_id);
  }
  return restricted;
};

/**
 * With a child named, only the albums for that child, and in "All videos" only the
 * videos that child may see: those in an album they can see, or in no album at all.
 */
const childFeed = (childId?: string | null): ChildFeed => {
  const db = database();
  const rows = db.getAllSync<VideoRow>(
    "select * from video where status = 'published' order by created_at, id",
  );
  const members = db.getAllSync<{ album_id: string; video_id: string }>(
    "select album_id, video_id from album_video order by position",
  );
  const limits = audience();
  const visible = (albumKey: string) => {
    const only = limits[albumKey];
    return !childId || only === undefined || only.includes(childId);
  };
  const inSomeAlbum = new Set(members.map((member) => member.video_id));
  const allowed = new Set(
    members.filter((member) => visible(member.album_id)).map((member) => member.video_id),
  );
  const videos = new Map(rows.map((row) => [row.id, toChildVideo(row)]));
  const albums = listAlbums();
  return {
    allVideos: [...videos.values()].filter(
      (video) => !childId || allowed.has(video.id) || !inSomeAlbum.has(video.id),
    ),
    albums: albums.flatMap(({ key, labels, artwork }) => {
      if (!visible(key)) return [];
      const inAlbum = members.flatMap((member) => {
        const video = member.album_id === key ? videos.get(member.video_id) : undefined;
        return video ? [video] : [];
      });
      return inAlbum.length > 0 ? [{ key, labels, artwork, videos: inAlbum }] : [];
    }),
    albumKeys: albums.map((album) => album.key),
  };
};

const overview = (): Overview => {
  const db = database();
  const rows = db.getAllSync<{ status: VideoStatus; count: number; bytes: number }>(
    `select status, count(*) as count, sum(stored_bytes + custom_thumbnail_bytes) as bytes
     from video group by status`,
  );
  const albums = db.getFirstSync<{ count: number }>("select count(*) as count from album");
  const count = (status: VideoStatus) => rows.find((row) => row.status === status)?.count ?? 0;
  return {
    published: count("published"),
    draft: count("draft"),
    hidden: count("hidden"),
    processing: count("processing") + count("uploading"),
    failed: count("failed"),
    albums: albums?.count ?? 0,
    storageBytes: rows.reduce((total, row) => total + row.bytes, 0),
  };
};

/** Takes a picked file in, then has the device read it. Its row is written once it is all there. */
const addFromDevice = async (
  file: DeviceFile,
  details: {
    title?: string;
    contentLanguage: ContentLanguage;
    albumKeys: ReadonlyArray<string>;
    publish?: boolean;
    fingerprint?: string;
  },
  videoId?: string,
): Promise<Video> => {
  ensureDirectories();
  const id = videoId ?? randomUUID();
  // A phone's send that is finishing again already holds its slot.
  const again = videoId && database().getFirstSync("select 1 from video where id = ?", id);
  const release = again ? () => {} : holdVideoSlot(id);
  const extension = safeExtension(file.name);
  const to = videoFile(id, extension);
  try {
    await takeFile(new File(file.uri), to);
  } catch {
    release();
    throw new ApiError(422, { reason: "storage" });
  }
  const now = Date.now();
  const title = (details.title?.trim() || file.name.replace(/\.[^.]*$/, "")).slice(
    0,
    titleMaxLength,
  );
  const db = database();
  // In the same turn as the row, so the video is never counted twice or not at all.
  release();
  db.withTransactionSync(() => {
    db.runSync(
      `insert into video (id, file_name, file_ext, title, content_language, status, source_bytes,
         stored_bytes, publish_when_ready, fingerprint, created_at, updated_at)
       values (?, ?, ?, ?, ?, 'processing', ?, ?, ?, ?, ?, ?)`,
      id,
      file.name.slice(0, 255),
      extension,
      title || "Video",
      details.contentLanguage,
      to.size,
      to.size,
      details.publish ? 1 : 0,
      details.fingerprint ?? null,
      now,
      now,
    );
    setVideoAlbums(id, details.albumKeys);
  });
  schedule(id);
  return mustFind(id);
};

export const knownFingerprints = (fingerprints: ReadonlyArray<string>) =>
  fingerprints.filter((fingerprint) =>
    database().getFirstSync(
      "select 1 from video where fingerprint = ? and status != 'failed'",
      fingerprint,
    ),
  );

const pictureProblem = (picture: Bytes) => {
  const size = picture instanceof Uint8Array ? picture.byteLength : picture.size;
  if (size === 0) return "damaged";
  return size > maxThumbnailBytes ? "too-large" : null;
};

/** Another picture for the video, in a new file so no loader keeps showing the old one. */
const replaceThumbnail = async (row: VideoRow, bytes: Uint8Array | null) => {
  const version = row.thumbnail_version + 1;
  const next = thumbnailFile(row.id, version);
  if (bytes) {
    next.write(bytes);
  } else {
    const auto = autoThumbnailFile(row.id);
    // Whole before anything is told to show it.
    if (auto.exists) await auto.copy(next, { overwrite: true });
  }
  removeFile(thumbnailFile(row.id, row.thumbnail_version));
  database().runSync(
    `update video set custom_thumbnail_bytes = ?, thumbnail_version = ?, updated_at = ?
     where id = ?`,
    bytes?.byteLength ?? 0,
    version,
    Date.now(),
    row.id,
  );
};

export const library: LibraryApi = {
  known: async (_household, fingerprints) => knownFingerprints(fingerprints),
  videos: async () => {
    const rows = database().getAllSync<VideoRow>(
      "select * from video order by created_at desc, id",
    );
    const keys = albumKeysByVideo();
    return rows.map((row) => toVideo(row, keys.get(row.id) ?? []));
  },
  video: async (_household, id) => mustFind(id),
  updateVideo: async (_household, id, details: VideoDetails) => {
    const row = findRow(id);
    if (!row) throw notFound();
    const { titles, descriptions } = details;
    const db = database();
    db.withTransactionSync(() => {
      db.runSync(
        `update video set title = ?, description = ?, title_ar = ?, title_en = ?,
           description_ar = ?, description_en = ?, content_language = ?, updated_at = ?
         where id = ?`,
        details.title?.trim() || row.title,
        details.description === undefined ? row.description : orNull(details.description?.trim()),
        titles ? orNull(titles["ar-EG"]?.trim()) : row.title_ar,
        titles ? orNull(titles.en?.trim()) : row.title_en,
        descriptions ? orNull(descriptions["ar-EG"]?.trim()) : row.description_ar,
        descriptions ? orNull(descriptions.en?.trim()) : row.description_en,
        details.contentLanguage ?? row.content_language,
        Date.now(),
        id,
      );
      if (details.albumKeys) setVideoAlbums(id, details.albumKeys);
    });
    return mustFind(id);
  },
  publish: async (_household, id, choice) => {
    const row = findRow(id);
    if (!row) throw notFound();
    if (!ready.includes(row.status)) throw conflict("not-ready");
    const now = Date.now();
    const db = database();
    db.withTransactionSync(() => {
      db.runSync(
        `update video set status = 'published', content_language = ?,
           published_at = coalesce(published_at, ?), updated_at = ?
         where id = ?`,
        choice.contentLanguage,
        now,
        now,
        id,
      );
      setVideoAlbums(id, choice.albumKeys);
    });
    return mustFind(id);
  },
  unpublish: async (_household, id) => transition(id, "draft", ["published", "hidden"]),
  hide: async (_household, id) => transition(id, "hidden", ["published"]),
  deleteVideo: async (_household, id, permanent) => {
    const video = findVideo(id);
    if (!video) throw notFound();
    if (!permanent) {
      const albums = listAlbums().filter((album) => video.albumKeys.includes(album.key));
      throw new ApiError(409, {
        albums: albums.map((album) => ({
          key: album.key,
          labels: { ...album.labels } as Record<string, string>,
        })),
      });
    }
    const row = findRow(id);
    const db = database();
    db.withTransactionSync(() => {
      db.runSync("delete from album_video where video_id = ?", id);
      db.runSync("delete from video where id = ?", id);
    });
    if (row) removeVideoFiles(id, row.file_ext);
  },
  setThumbnail: async (_household, id, picture) => {
    const row = findRow(id);
    if (!row) throw notFound();
    if (!ready.includes(row.status)) throw conflict("not-ready");
    const problem = pictureProblem(picture);
    if (problem) throw new ApiError(422, { reason: problem });
    await replaceThumbnail(row, await toBytes(picture));
    return mustFind(id);
  },
  resetThumbnail: async (_household, id) => {
    const row = findRow(id);
    if (!row) throw notFound();
    await replaceThumbnail(row, null);
    return mustFind(id);
  },

  albums: async () => listAlbums(),
  album: async (_household, key) => albumDetail(key),
  createAlbum: async (_household, input, chosenKey) => {
    const { arabic, english } = albumLabels(input);
    if (!arabic && !english) throw conflict("title-required");
    if (!(chosenKey && findAlbum(chosenKey))) requireRoom("albums");
    // A phone that was offline made the key itself, so replaying it twice makes one album.
    const key = chosenKey ?? randomUUID();
    if (chosenKey && findAlbum(chosenKey)) return must(findAlbum(chosenKey));
    database().runSync(
      `insert into album (id, artwork, label_ar, label_en, position, created_at)
       select ?, ?, ?, ?, coalesce(max(position), 0) + 1, ? from album`,
      key,
      input.artwork,
      arabic,
      english,
      Date.now(),
    );
    return must(findAlbum(key));
  },
  updateAlbum: async (_household, key, input) => {
    if (!findAlbum(key)) throw notFound();
    const { arabic, english } = albumLabels(input);
    if (!arabic && !english) throw conflict("title-required");
    database().runSync(
      "update album set artwork = ?, label_ar = ?, label_en = ? where id = ?",
      input.artwork,
      arabic,
      english,
      key,
    );
    return must(findAlbum(key));
  },
  deleteAlbum: async (_household, key) => {
    if (!findAlbum(key)) throw notFound();
    const db = database();
    // Only the album and its list go: every video stays in the library.
    db.withTransactionSync(() => {
      db.runSync("delete from album_video where album_id = ?", key);
      db.runSync("delete from album_child where album_id = ?", key);
      db.runSync("delete from album where id = ?", key);
    });
  },
  reorderAlbum: async (_household, key, videoIds) => {
    if (!findAlbum(key)) throw notFound();
    const db = database();
    const members = db.getAllSync<{ video_id: string }>(
      "select video_id from album_video where album_id = ?",
      key,
    );
    const given = new Set(videoIds);
    const same =
      given.size === videoIds.length &&
      given.size === members.length &&
      members.every((member) => given.has(member.video_id));
    if (!same) throw conflict("order-mismatch");
    db.withTransactionSync(() => {
      for (const [index, videoId] of videoIds.entries()) {
        db.runSync(
          "update album_video set position = ? where album_id = ? and video_id = ?",
          index + 1,
          key,
          videoId,
        );
      }
    });
    return albumDetail(key);
  },
  removeFromAlbum: async (_household, key, videoId) => {
    if (!findAlbum(key)) throw notFound();
    database().runSync("delete from album_video where album_id = ? and video_id = ?", key, videoId);
    return albumDetail(key);
  },

  // A picked file is copied in (`addFromDevice`), never sent in parts.
  uploads: {
    start: async () => {
      throw new ApiError(501);
    },
    status: async () => {
      throw new ApiError(501);
    },
    sendPart: async () => {
      throw new ApiError(501);
    },
    complete: async () => {
      throw new ApiError(501);
    },
    cancel: async () => {},
  },
  queue: null,
  addFromDevice: async (_household, file, details) => addFromDevice(file, details),

  childFeed: async (childId) => childFeed(childId),

  albumAudience: async () => audience(),
  setAlbumAudience: async (_household, key, childIds) => {
    const db = database();
    if (!db.getFirstSync("select 1 from album where id = ?", key)) throw notFound();
    db.withTransactionSync(() => {
      db.runSync("delete from album_child where album_id = ?", key);
      const known = new Set(
        db.getAllSync<{ id: string }>("select id from child").map((row) => row.id),
      );
      const wanted = [...new Set(childIds)].filter((id) => known.has(id));
      db.runSync("update album set restricted = ? where id = ?", wanted.length > 0 ? 1 : 0, key);
      for (const id of wanted) {
        db.runSync("insert into album_child (album_id, child_id) values (?, ?)", key, id);
      }
    });
  },
};

export const libraryOverview = overview;

/** For the LAN service: the same as `addFromDevice`, with the id a paired phone chose. */
export const addVideoFile = addFromDevice;
export const videoById = (id: string) => mustFind(id);

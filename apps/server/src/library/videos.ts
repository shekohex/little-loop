/**
 * Videos in one household's library. Metadata only; the bytes are in the Media
 * bucket.
 */
import type {
  ChildFeed,
  ChildVideo,
  ContentLanguage,
  LocalizedText,
  MediaFailure,
  Overview,
  Video,
  VideoDetails,
  VideoStatus,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";
import { listAlbums, setVideoAlbums } from "./albums.ts";
import { audience } from "./repository.ts";

export interface VideoRow {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly title_ar: string | null;
  readonly title_en: string | null;
  readonly description_ar: string | null;
  readonly description_en: string | null;
  readonly content_language: ContentLanguage;
  readonly status: VideoStatus;
  readonly failure: MediaFailure | null;
  readonly source_bytes: number;
  readonly stored_bytes: number;
  readonly thumbnail_version: number;
  readonly custom_thumbnail_bytes: number;
  readonly custom_thumbnail_gen: string | null;
  readonly custom_thumbnail_at: number;
  readonly duration_ms: number | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly upload_id: string | null;
  readonly created_at: number;
  readonly updated_at: number;
  readonly published_at: number | null;
  readonly publish_when_ready: number;
}

/** What the media processor learned about a finished video. */
export interface ProcessedMedia {
  readonly durationMs: number;
  readonly width: number;
  readonly height: number;
  readonly videoCodec: string;
  readonly audioCodec: string | null;
  readonly storedBytes: number;
}

export interface UploadState {
  readonly uploadId: string;
  readonly sourceBytes: number;
  readonly parts: ReadonlyArray<{ readonly partNumber: number; readonly etag: string }>;
}

export const localized = (ar: string | null, en: string | null): LocalizedText => ({
  ...(ar === null ? {} : { "ar-EG": ar }),
  ...(en === null ? {} : { en }),
});

export const toVideo = (row: VideoRow, albumKeys: ReadonlyArray<string>): Video => ({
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

const albumKeysByVideo = Effect.fn("videos.albumKeys")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ video_id: string; album_id: string }>`
    select m.video_id, m.album_id from album_video m
    join album a on a.id = m.album_id order by a.position, a.created_at`;
  const keys = new Map<string, string[]>();
  for (const row of rows) {
    const list = keys.get(row.video_id);
    if (list) list.push(row.album_id);
    else keys.set(row.video_id, [row.album_id]);
  }
  return keys;
});

export const listVideos = Effect.fn("videos.list")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<VideoRow>`select * from video order by created_at desc, id`;
  const keys = yield* albumKeysByVideo();
  return rows.map((row) => toVideo(row, keys.get(row.id) ?? []));
});

const findRow = Effect.fn("videos.findRow")(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<VideoRow>`select * from video where id = ${id}`;
  return row ?? null;
});

export const findVideo = Effect.fn("videos.find")(function* (id: string) {
  const row = yield* findRow(id);
  if (!row) return null;
  const keys = yield* albumKeysByVideo();
  return toVideo(row, keys.get(id) ?? []);
});

/**
 * An upload that stopped half way is not in the library, and neither is a video
 * that failed. One still arriving counts while parts keep coming.
 */
const arrivingMs = 2 * 60_000;

export const knownFingerprints = Effect.fn("videos.knownFingerprints")(function* (
  fingerprints: ReadonlyArray<string>,
) {
  if (fingerprints.length === 0) return [];
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ fingerprint: string }>`
    select distinct fingerprint from video
    where ${sql.in("fingerprint", fingerprints)} and status != 'failed'
      and (status != 'uploading' or updated_at > ${Date.now() - arrivingMs})`;
  return rows.map((row) => row.fingerprint);
});

export const createVideo = Effect.fn("videos.create")(function* (input: {
  readonly id: string;
  readonly fileName: string;
  readonly title: string;
  readonly contentLanguage: ContentLanguage;
  readonly sourceBytes: number;
  readonly uploadId: string;
  readonly albumKeys: ReadonlyArray<string>;
  readonly publish: boolean;
  readonly fingerprint: string | null;
}) {
  const sql = yield* SqlClient.SqlClient;
  const now = Date.now();
  yield* sql`
    insert into video (id, file_name, title, content_language, status, source_bytes,
      stored_bytes, upload_id, publish_when_ready, fingerprint, created_at, updated_at)
    values (${input.id}, ${input.fileName}, ${input.title}, ${input.contentLanguage}, 'uploading',
      ${input.sourceBytes}, 0, ${input.uploadId}, ${input.publish ? 1 : 0}, ${input.fingerprint},
      ${now}, ${now})`;
  yield* setVideoAlbums(input.id, input.albumKeys);
});

/** A video that arrived from a link, already processed: a draft from the start. */
export const createImported = Effect.fn("videos.createImported")(function* (input: {
  readonly id: string;
  readonly fileName: string;
  readonly title: string;
  readonly contentLanguage: ContentLanguage;
  readonly sourceBytes: number;
  readonly media: ProcessedMedia;
}) {
  const sql = yield* SqlClient.SqlClient;
  const now = Date.now();
  const { media } = input;
  yield* sql`
    insert into video (id, file_name, title, content_language, status, source_bytes,
      stored_bytes, duration_ms, width, height, video_codec, audio_codec, created_at, updated_at)
    values (${input.id}, ${input.fileName}, ${input.title}, ${input.contentLanguage}, 'draft',
      ${input.sourceBytes}, ${media.storedBytes}, ${media.durationMs}, ${media.width},
      ${media.height}, ${media.videoCodec}, ${media.audioCodec}, ${now}, ${now})
    on conflict (id) do nothing`;
});

export const findUpload = Effect.fn("videos.findUpload")(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* findRow(id);
  if (row?.status !== "uploading" || row.upload_id === null) return null;
  const parts = yield* sql<{ part_number: number; etag: string }>`
    select part_number, etag from upload_part where video_id = ${id} order by part_number`;
  return {
    uploadId: row.upload_id,
    sourceBytes: row.source_bytes,
    parts: parts.map((part) => ({ partNumber: part.part_number, etag: part.etag })),
  } satisfies UploadState;
});

/** `false` if the upload was cancelled while this part was on its way. */
export const recordPart = Effect.fn("videos.recordPart")(function* (
  id: string,
  partNumber: number,
  etag: string,
  size: number,
) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* findRow(id);
  if (row?.status !== "uploading") return false;
  yield* sql`
    insert into upload_part (video_id, part_number, etag, size)
    values (${id}, ${partNumber}, ${etag}, ${size})
    on conflict (video_id, part_number) do update set etag = excluded.etag, size = excluded.size`;
  yield* sql`
    update video set updated_at = ${Date.now()},
      stored_bytes = (select coalesce(sum(size), 0) from upload_part where video_id = ${id})
    where id = ${id}`;
  return true;
});

const forgetParts = Effect.fn("videos.forgetParts")(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`delete from upload_part where video_id = ${id}`;
});

export const startProcessing = Effect.fn("videos.startProcessing")(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update video set status = 'processing', upload_id = null, stored_bytes = source_bytes,
      updated_at = ${Date.now()}
    where id = ${id} and status = 'uploading'`;
  yield* forgetParts(id);
  return yield* findVideo(id);
});

/**
 * Makes a processed video a private draft, or publishes it if that was asked for
 * when it was sent. `false` if the library no longer wants it, so its bytes have
 * to go.
 */
export const finishProcessing = Effect.fn("videos.finishProcessing")(function* (
  id: string,
  media: ProcessedMedia,
) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* findRow(id);
  if (!row) return false;
  if (row.status === "processing" || row.status === "uploading") {
    const publish = row.publish_when_ready === 1;
    yield* sql`
      update video set status = ${publish ? "published" : "draft"}, failure = null,
        published_at = ${publish ? Date.now() : null}, upload_id = null,
        stored_bytes = ${media.storedBytes}, duration_ms = ${media.durationMs},
        width = ${media.width}, height = ${media.height}, video_codec = ${media.videoCodec},
        audio_codec = ${media.audioCodec}, updated_at = ${Date.now()}
      where id = ${id}`;
    yield* forgetParts(id);
  }
  return true;
});

export const failProcessing = Effect.fn("videos.failProcessing")(function* (
  id: string,
  failure: MediaFailure,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update video set status = 'failed', failure = ${failure}, upload_id = null, stored_bytes = 0,
      updated_at = ${Date.now()}
    where id = ${id} and status in ('uploading', 'processing')`;
  yield* forgetParts(id);
});

/** An empty translation is stored as none. */
const orNull = (value: string | null | undefined) => (value ? value : null);

export const updateVideo = Effect.fn("videos.update")(function* (
  id: string,
  details: VideoDetails,
) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* findRow(id);
  if (!row) return null;
  const { titles, descriptions } = details;
  yield* sql`
    update video set
      title = ${details.title ?? row.title},
      description = ${details.description === undefined ? row.description : orNull(details.description)},
      title_ar = ${titles ? orNull(titles["ar-EG"]) : row.title_ar},
      title_en = ${titles ? orNull(titles.en) : row.title_en},
      description_ar = ${descriptions ? orNull(descriptions["ar-EG"]) : row.description_ar},
      description_en = ${descriptions ? orNull(descriptions.en) : row.description_en},
      content_language = ${details.contentLanguage ?? row.content_language},
      updated_at = ${Date.now()}
    where id = ${id}`;
  if (details.albumKeys) yield* setVideoAlbums(id, details.albumKeys);
  return yield* findVideo(id);
});

/** The statuses of a video that has been processed and can be shown. */
const ready: ReadonlyArray<VideoStatus> = ["draft", "published", "hidden"];

export type Transition = Video | "not-found" | "not-ready";

export const publishVideo = Effect.fn("videos.publish")(function* (
  id: string,
  albumKeys: ReadonlyArray<string>,
  contentLanguage: ContentLanguage,
) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* findRow(id);
  if (!row) return "not-found" as const;
  if (!ready.includes(row.status)) return "not-ready" as const;
  const now = Date.now();
  yield* sql`
    update video set status = 'published', content_language = ${contentLanguage},
      published_at = coalesce(published_at, ${now}), updated_at = ${now}
    where id = ${id}`;
  yield* setVideoAlbums(id, albumKeys);
  return (yield* findVideo(id)) ?? ("not-found" as const);
});

const move = (to: "draft" | "hidden", from: ReadonlyArray<VideoStatus>) =>
  Effect.fn("videos.move")(function* (id: string) {
    const sql = yield* SqlClient.SqlClient;
    const row = yield* findRow(id);
    if (!row) return "not-found" as const;
    // Asking twice is fine.
    if (row.status !== to) {
      if (!from.includes(row.status)) return "not-ready" as const;
      yield* sql`
        update video set status = ${to}, updated_at = ${Date.now()},
          published_at = ${to === "draft" ? null : row.published_at}
        where id = ${id}`;
    }
    return (yield* findVideo(id)) ?? ("not-found" as const);
  });

export const unpublishVideo = move("draft", ["published", "hidden"]);
export const hideVideo = move("hidden", ["published"]);

export const removeVideo = Effect.fn("videos.remove")(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* findRow(id);
  if (!row) return null;
  yield* sql`delete from album_video where video_id = ${id}`;
  yield* forgetParts(id);
  yield* sql`delete from video where id = ${id}`;
  return { uploadId: row.upload_id };
});

export const overview = Effect.fn("videos.overview")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ status: VideoStatus; count: number; bytes: number }>`
    select status, count(*) as count, sum(stored_bytes + custom_thumbnail_bytes) as bytes
    from video group by status`;
  const [albums] = yield* sql<{ count: number }>`select count(*) as count from album`;
  const count = (status: VideoStatus) => rows.find((row) => row.status === status)?.count ?? 0;
  return {
    published: count("published"),
    draft: count("draft"),
    hidden: count("hidden"),
    processing: count("processing") + count("uploading"),
    failed: count("failed"),
    albums: albums?.count ?? 0,
    storageBytes: rows.reduce((total, row) => total + row.bytes, 0),
  } satisfies Overview;
});

/**
 * What may be served for this video, if anything: only processed videos have
 * bytes to serve, and only published ones are for the child.
 */
export const playable = Effect.fn("videos.playable")(function* (id: string) {
  const row = yield* findRow(id);
  if (!row || !ready.includes(row.status)) return null;
  return {
    published: row.status === "published",
    customThumbnail: row.custom_thumbnail_bytes > 0,
    thumbnailGeneration: row.custom_thumbnail_gen,
  };
});

export const thumbnailGeneration = Effect.fn("videos.thumbnailGeneration")(function* (id: string) {
  return (yield* findRow(id))?.custom_thumbnail_gen ?? null;
});

/**
 * Takes a processed picture into use, unless a later choice has been made since
 * it was asked for. `replaced` is the picture it took over from, if any.
 */
export const setThumbnail = Effect.fn("videos.setThumbnail")(function* (
  id: string,
  generation: string | null,
  bytes: number,
  requestedAt: number,
) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* findRow(id);
  if (!row || row.custom_thumbnail_at > requestedAt) return null;
  yield* sql`
    update video set custom_thumbnail_bytes = ${bytes}, custom_thumbnail_gen = ${generation},
      custom_thumbnail_at = ${requestedAt}, thumbnail_version = thumbnail_version + 1,
      updated_at = ${Date.now()}
    where id = ${id}`;
  const replaced = row.custom_thumbnail_bytes > 0 && row.custom_thumbnail_gen !== generation;
  return { replaced: replaced ? { generation: row.custom_thumbnail_gen } : null };
});

/** Back to the picture taken from the video. */
export const clearThumbnail = Effect.fn("videos.clearThumbnail")(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* findRow(id);
  yield* sql`
    update video set custom_thumbnail_bytes = 0, custom_thumbnail_gen = null,
      custom_thumbnail_at = ${Date.now()}, thumbnail_version = thumbnail_version + 1,
      updated_at = ${Date.now()}
    where id = ${id}`;
  const video = yield* findVideo(id);
  return video ? { video, generation: row?.custom_thumbnail_gen ?? null } : null;
});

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
  mediaUrl: `/api/child/media/${row.id}`,
  thumbnailUrl: `/api/child/media/${row.id}/thumbnail?v=${row.thumbnail_version}`,
});

/**
 * With a child named, only the albums for that child, and in "All videos" only the
 * videos that child may see: those in an album they can see, or in no album at all.
 * Without one (an older device), everything published.
 */
export const childFeed = Effect.fn("videos.childFeed")(function* (childId: string | null) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<VideoRow>`
    select * from video where status = 'published' order by created_at, id`;
  const members = yield* sql<{ album_id: string; video_id: string }>`
    select album_id, video_id from album_video order by position`;
  const limits = yield* audience();
  const visible = (albumKey: string) => {
    const only = limits[albumKey];
    return !childId || only === undefined || only.includes(childId);
  };
  const inSomeAlbum = new Set(members.map((member) => member.video_id));
  const allowed = new Set(
    members.filter((member) => visible(member.album_id)).map((member) => member.video_id),
  );
  const videos = new Map(rows.map((row) => [row.id, toChildVideo(row)]));
  const albums = yield* listAlbums();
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
  } satisfies ChildFeed;
});

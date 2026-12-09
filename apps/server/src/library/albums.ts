/**
 * Albums and which videos are in them. Membership is only a reference: nothing
 * here ever deletes a video or its bytes.
 */
import type { AlbumInput, AlbumSummary } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";
import { localized, toVideo, type VideoRow } from "./videos.ts";

interface AlbumRow {
  readonly id: string;
  readonly artwork: string;
  readonly label_ar: string | null;
  readonly label_en: string | null;
  readonly video_count: number;
  readonly published_count: number;
}

const toSummary = (row: AlbumRow): AlbumSummary => ({
  key: row.id,
  artwork: row.artwork,
  labels: localized(row.label_ar, row.label_en),
  videoCount: row.video_count,
  publishedCount: row.published_count,
});

export const listAlbums = Effect.fn("albums.list")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<AlbumRow>`
    select a.id, a.artwork, a.label_ar, a.label_en,
      count(v.id) as video_count,
      count(case when v.status = 'published' then 1 end) as published_count
    from album a
    left join album_video m on m.album_id = a.id
    left join video v on v.id = m.video_id
    group by a.id order by a.position, a.created_at`;
  return rows.map(toSummary);
});

const findAlbum = Effect.fn("albums.find")(function* (key: string) {
  const albums = yield* listAlbums();
  return albums.find((album) => album.key === key) ?? null;
});

export const albumDetail = Effect.fn("albums.detail")(function* (key: string) {
  const sql = yield* SqlClient.SqlClient;
  const album = yield* findAlbum(key);
  if (!album) return null;
  const rows = yield* sql<VideoRow>`
    select v.* from album_video m join video v on v.id = m.video_id
    where m.album_id = ${key} order by m.position`;
  const members = yield* sql<{ video_id: string; album_id: string }>`
    select video_id, album_id from album_video`;
  return {
    album,
    videos: rows.map((row) =>
      toVideo(
        row,
        members.filter((member) => member.video_id === row.id).map((member) => member.album_id),
      ),
    ),
  };
});

const labels = (input: AlbumInput) => ({
  arabic: input.labels["ar-EG"] || null,
  english: input.labels.en || null,
});

export const createAlbum = Effect.fn("albums.create")(function* (input: AlbumInput) {
  const sql = yield* SqlClient.SqlClient;
  const { arabic, english } = labels(input);
  if (!arabic && !english) return "title-required" as const;
  const key = crypto.randomUUID();
  yield* sql`
    insert into album (id, artwork, label_ar, label_en, position, created_at)
    select ${key}, ${input.artwork}, ${arabic}, ${english}, coalesce(max(position), 0) + 1,
      ${Date.now()}
    from album`;
  return (yield* findAlbum(key)) ?? ("not-found" as const);
});

export const updateAlbum = Effect.fn("albums.update")(function* (key: string, input: AlbumInput) {
  const sql = yield* SqlClient.SqlClient;
  const { arabic, english } = labels(input);
  if (!(yield* findAlbum(key))) return "not-found" as const;
  if (!arabic && !english) return "title-required" as const;
  yield* sql`
    update album set artwork = ${input.artwork}, label_ar = ${arabic}, label_en = ${english}
    where id = ${key}`;
  return (yield* findAlbum(key)) ?? ("not-found" as const);
});

/**
 * `null` if there is no such album. Only the album and its list go: every video
 * stays in the library, in its other albums and in its published state.
 */
export const deleteAlbum = Effect.fn("albums.delete")(function* (key: string) {
  const sql = yield* SqlClient.SqlClient;
  if (!(yield* findAlbum(key))) return null;
  yield* sql`delete from album_video where album_id = ${key}`;
  yield* sql`delete from album_child where album_id = ${key}`;
  yield* sql`delete from album where id = ${key}`;
  return true;
});

/** Puts a video in exactly these albums. New ones get it at the end. */
export const setVideoAlbums = Effect.fn("albums.setVideoAlbums")(function* (
  videoId: string,
  keys: ReadonlyArray<string>,
) {
  const sql = yield* SqlClient.SqlClient;
  const albums = yield* sql<{ id: string }>`select id from album`;
  const current = yield* sql<{ album_id: string }>`
    select album_id from album_video where video_id = ${videoId}`;
  const wanted = new Set(albums.map((album) => album.id).filter((id) => keys.includes(id)));
  for (const { album_id } of current) {
    if (wanted.delete(album_id)) continue;
    yield* sql`delete from album_video where video_id = ${videoId} and album_id = ${album_id}`;
  }
  for (const key of wanted) {
    yield* sql`
      insert into album_video (album_id, video_id, position)
      select ${key}, ${videoId}, coalesce(max(position), 0) + 1
      from album_video where album_id = ${key}`;
  }
});

export const reorderAlbum = Effect.fn("albums.reorder")(function* (
  key: string,
  videoIds: ReadonlyArray<string>,
) {
  const sql = yield* SqlClient.SqlClient;
  if (!(yield* findAlbum(key))) return "not-found" as const;
  const members = yield* sql<{ video_id: string }>`
    select video_id from album_video where album_id = ${key}`;
  const given = new Set(videoIds);
  // Someone else may have changed the album since this order was made.
  const same =
    given.size === videoIds.length &&
    given.size === members.length &&
    members.every((member) => given.has(member.video_id));
  if (!same) return "order-mismatch" as const;
  for (const [index, videoId] of videoIds.entries()) {
    yield* sql`
      update album_video set position = ${index + 1}
      where album_id = ${key} and video_id = ${videoId}`;
  }
  return (yield* albumDetail(key)) ?? ("not-found" as const);
});

export const removeFromAlbum = Effect.fn("albums.removeVideo")(function* (
  key: string,
  videoId: string,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`delete from album_video where album_id = ${key} and video_id = ${videoId}`;
  return yield* albumDetail(key);
});

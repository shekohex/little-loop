/**
 * The on-device library: one SQLite file in the app's private storage, shaped
 * like the server's per-household library so both answer with the same
 * `@littleloop/shared` types. One household and its albums and videos per
 * install; the child table can hold more than one profile, ready for later.
 *
 * The schema version is SQLite's own `user_version`: each entry of `migrations`
 * runs once, in order, inside a transaction.
 */

import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";
import { AppState } from "react-native";

const migrations: ReadonlyArray<string> = [
  `
  create table household (
    id text not null primary key,
    name text not null,
    created_at integer not null,
    -- Set once the optional child profile step was answered, saved or skipped.
    child_setup_at integer,
    -- "Motion & celebrations", as JSON. Null means the defaults.
    motion text
  );

  create table child (
    id text not null primary key,
    household_id text not null,
    display_name text,
    avatar text not null,
    created_at integer not null,
    updated_at integer not null
  );

  create table album (
    id text not null primary key,
    artwork text not null,
    label_ar text,
    label_en text,
    position integer not null,
    created_at integer not null
  );

  -- Metadata only: the file is videos/<id>.<ext> and the pictures are
  -- thumbnails/<id>.<thumbnail_version>.jpg, all in the app's private storage.
  create table video (
    id text not null primary key,
    file_name text not null,
    file_ext text not null,
    title text not null,
    description text,
    title_ar text,
    title_en text,
    description_ar text,
    description_en text,
    content_language text not null,
    status text not null,
    failure text,
    source_bytes integer not null,
    stored_bytes integer not null,
    -- Changes whenever the shown picture does, so no loader keeps an old one.
    thumbnail_version integer not null default 1,
    -- 0 while the picture is the one taken from the video.
    custom_thumbnail_bytes integer not null default 0,
    duration_ms integer,
    width integer,
    height integer,
    created_at integer not null,
    updated_at integer not null,
    published_at integer
  );

  create table album_video (
    album_id text not null,
    video_id text not null,
    position integer not null,
    primary key (album_id, video_id)
  );
  create index album_video_by_video on album_video (video_id);

  -- Small things this install remembers: the language, when it began.
  create table setting (
    key text not null primary key,
    value text not null
  );

  -- The first learning collections, as the server gives every household.
  insert into album (id, artwork, label_ar, label_en, position, created_at) values
    ('animals', 'animals', 'الحيوانات', 'Animals', 1, cast(strftime('%s', 'now') as integer) * 1000),
    ('numbers', 'numbers', 'الأرقام', 'Numbers', 2, cast(strftime('%s', 'now') as integer) * 1000),
    ('songs', 'songs', 'أغاني تعليمية', 'Learning Songs', 3, cast(strftime('%s', 'now') as integer) * 1000);
  `,
  // LAN: a send from a paired phone, kept until its file is a video.
  `
  create table lan_upload (
    id text not null primary key,
    file_name text not null,
    size integer not null,
    title text,
    content_language text not null,
    album_keys text not null,
    created_at integer not null,
    completed_at integer
  );
  `,
  // Several children: an album can be limited to some of them. An album with
  // restricted = 0 is for every child; with 1 it is only for the children listed in
  // album_child (possibly none, after the only child it was for was removed).
  `
  alter table album add column restricted integer not null default 0;
  create table album_child (
    album_id text not null,
    child_id text not null,
    primary key (album_id, child_id)
  );
  create index album_child_by_child on album_child (child_id);
  `,
  // "Copy my library": what has been copied between this device and a server, so an
  // interrupted copy carries on where it stopped and a second copy skips what is there.
  `
  create table copy_item (
    job_id text not null,
    kind text not null,
    source_id text not null,
    target_id text,
    stage text not null,
    note text,
    updated_at integer not null,
    primary key (job_id, kind, source_id)
  );
  `,
  // Bulk adding: publish a video as soon as it is ready, if that was asked for.
  `
  alter table video add column publish_when_ready integer not null default 0;
  alter table lan_upload add column publish integer not null default 0;
  `,
  // Recognizing a file that was added before. Null for what was added before this.
  `
  alter table video add column fingerprint text;
  create index video_by_fingerprint on video (fingerprint);
  alter table lan_upload add column fingerprint text;
  `,
];

const open = (): SQLiteDatabase => {
  const db = openDatabaseSync("littleloop.db");
  db.execSync("pragma journal_mode = wal");
  const row = db.getFirstSync<{ user_version: number }>("pragma user_version");
  for (let version = row?.user_version ?? 0; version < migrations.length; version += 1) {
    const sql = migrations[version] ?? "";
    db.withTransactionSync(() => {
      db.execSync(sql);
      db.execSync(`pragma user_version = ${version + 1}`);
    });
  }
  // Auto Backup copies only the main file (see `plugins/with-backup-rules.js`), so
  // fold the write-ahead log into it whenever the app leaves the screen.
  AppState.addEventListener("change", (state) => {
    if (state === "active") return;
    // TRUNCATE needs the file to itself; if something is reading, PASSIVE still copies what it can.
    for (const mode of ["truncate", "passive"]) {
      try {
        const [result] = db.getAllSync<{ busy: number; log: number; checkpointed: number }>(
          `pragma wal_checkpoint(${mode})`,
        );
        if (__DEV__) {
          console.info(
            `wal checkpoint ${mode}: busy=${result?.busy} log=${result?.log} done=${result?.checkpointed}`,
          );
        }
        if (result && result.busy === 0) break;
      } catch (error) {
        if (__DEV__) console.warn(`wal checkpoint ${mode} failed: ${(error as Error).message}`);
      }
    }
  });
  return db;
};

let opened: SQLiteDatabase | null = null;

/** Opened on first use, and migrated before anything reads it. */
export const database = () => {
  opened ??= open();
  return opened;
};

export const setting = {
  get: (key: string) =>
    database().getFirstSync<{ value: string }>("select value from setting where key = ?", key)
      ?.value ?? null,
  set: (key: string, value: string) => {
    database().runSync(
      "insert into setting (key, value) values (?, ?) on conflict (key) do update set value = excluded.value",
      key,
      value,
    );
  },
};

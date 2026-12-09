/**
 * What a grown-up's phone keeps about the child devices it manages, in its own
 * SQLite file (`lan.db`, never part of a backup): the devices, the last answers
 * it got from each (so the library can be read and edited out of range), the
 * outbox of edits waiting to be replayed, and the videos waiting to be sent.
 * Everything is keyed by the child device's id.
 */
import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";

const migrations: ReadonlyArray<string> = [
  `
  create table device (
    id text not null primary key,
    name text not null,
    -- JSON array of addresses, the one that worked last first.
    hosts text not null,
    port integer not null,
    -- The device's public key, which is the only one this phone accepts for it.
    fingerprint text not null,
    household_id text,
    paired_at integer not null,
    last_seen integer,
    -- 'removed' or 'key-changed': needs a new pairing.
    problem text,
    skipped integer not null default 0
  );

  create table cache (
    device_id text not null,
    key text not null,
    json text not null,
    fetched_at integer not null,
    primary key (device_id, key)
  );

  -- Edits made while the device was out of reach, replayed in seq order.
  create table outbox (
    seq integer primary key autoincrement,
    device_id text not null,
    method text not null,
    path text not null,
    body text,
    created_at integer not null,
    attempts integer not null default 0
  );

  -- Videos on their way to a device. The file is a private copy until it arrives.
  create table transfer (
    id text not null primary key,
    device_id text not null,
    file_uri text not null,
    file_name text not null,
    size integer not null,
    details text not null,
    state text not null,
    sent integer not null default 0,
    reason text,
    created_at integer not null
  );

  create table setting (
    key text not null primary key,
    value text not null
  );
  `,
];

const open = (): SQLiteDatabase => {
  const db = openDatabaseSync("lan.db");
  db.execSync("pragma journal_mode = wal");
  const row = db.getFirstSync<{ user_version: number }>("pragma user_version");
  for (let version = row?.user_version ?? 0; version < migrations.length; version += 1) {
    const sql = migrations[version] ?? "";
    db.withTransactionSync(() => {
      db.execSync(sql);
      db.execSync(`pragma user_version = ${version + 1}`);
    });
  }
  return db;
};

let opened: SQLiteDatabase | null = null;
export const lanDb = () => {
  opened ??= open();
  return opened;
};

export const lanSetting = {
  get: (key: string) =>
    lanDb().getFirstSync<{ value: string }>("select value from setting where key = ?", key)
      ?.value ?? null,
  set: (key: string, value: string) => {
    lanDb().runSync(
      "insert into setting (key, value) values (?, ?) on conflict (key) do update set value = excluded.value",
      key,
      value,
    );
  },
  remove: (key: string) => {
    lanDb().runSync("delete from setting where key = ?", key);
  },
};

export const cache = {
  get: <T>(deviceId: string, key: string): T | null => {
    const row = lanDb().getFirstSync<{ json: string }>(
      "select json from cache where device_id = ? and key = ?",
      deviceId,
      key,
    );
    return row ? (JSON.parse(row.json) as T) : null;
  },
  set: (deviceId: string, key: string, value: unknown) => {
    lanDb().runSync(
      `insert into cache (device_id, key, json, fetched_at) values (?, ?, ?, ?)
       on conflict (device_id, key) do update set json = excluded.json, fetched_at = excluded.fetched_at`,
      deviceId,
      key,
      JSON.stringify(value),
      Date.now(),
    );
  },
  remove: (deviceId: string, key: string) => {
    lanDb().runSync("delete from cache where device_id = ? and key = ?", deviceId, key);
  },
  /** Everything under a prefix, e.g. every album's own entry. */
  removePrefix: (deviceId: string, prefix: string) => {
    lanDb().runSync(
      "delete from cache where device_id = ? and key like ? escape '\\'",
      deviceId,
      `${prefix.replace(/[\\%_]/g, "\\$&")}%`,
    );
  },
};

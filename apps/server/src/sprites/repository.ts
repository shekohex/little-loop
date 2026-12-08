/** Which sprite packs there are, and which slot shows which. */
import type { SpriteAnimation, SpriteRefusal } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";

export interface StoredAnimation extends SpriteAnimation {
  /** SHA-256 of the atlas, which is also its name. */
  readonly atlas: string;
  readonly bytes: number;
}

export interface StoredManifest {
  readonly name: { readonly "ar-EG": string; readonly en: string };
  readonly author: string;
  readonly animations: Readonly<Record<string, StoredAnimation>>;
  readonly slots: Readonly<Record<string, string>>;
}

export interface StoredPack {
  readonly id: string;
  readonly version: number;
  readonly manifest: StoredManifest;
  readonly bytes: number;
  readonly uploadedBy: string;
  readonly uploadedAt: number;
}

export interface ActiveSlot {
  readonly slot: string;
  readonly packId: string;
  readonly version: number;
}

export type UploadOutcome =
  | { readonly ok: true; readonly id: string; readonly version: number }
  | { readonly ok: false; readonly reason: SpriteRefusal; readonly detail: string };

interface PackRow {
  readonly id: string;
  readonly version: number;
  readonly manifest: string;
  readonly bytes: number;
  readonly uploaded_by: string;
  readonly uploaded_at: number;
}

const toPack = (row: PackRow): StoredPack => ({
  id: row.id,
  version: row.version,
  manifest: JSON.parse(row.manifest) as StoredManifest,
  bytes: row.bytes,
  uploadedBy: row.uploaded_by,
  uploadedAt: row.uploaded_at,
});

export const listPacks = Effect.fn("sprites.list")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<PackRow>`select * from sprite_pack order by uploaded_at desc`;
  return rows.map(toPack);
});

export const listActive = Effect.fn("sprites.active")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ slot: string; pack_id: string; version: number }>`
    select slot, pack_id, version from sprite_slot order by slot`;
  return rows.map(
    (row): ActiveSlot => ({ slot: row.slot, packId: row.pack_id, version: row.version }),
  );
});

/** False when this version is already there: it is never overwritten. */
export const addPack = Effect.fn("sprites.add")(function* (pack: StoredPack) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`
    insert into sprite_pack (id, version, manifest, bytes, uploaded_by, uploaded_at)
    values (${pack.id}, ${pack.version}, ${JSON.stringify(pack.manifest)}, ${pack.bytes},
      ${pack.uploadedBy}, ${pack.uploadedAt})
    on conflict (id, version) do nothing
    returning id`;
  return rows.length > 0;
});

export const activate = Effect.fn("sprites.activate")(function* (
  slots: ReadonlyArray<string>,
  packId: string,
  version: number,
  actor: string,
) {
  const sql = yield* SqlClient.SqlClient;
  for (const slot of slots) {
    yield* sql`
      insert into sprite_slot (slot, pack_id, version, updated_by, updated_at)
      values (${slot}, ${packId}, ${version}, ${actor}, ${Date.now()})
      on conflict (slot) do update set pack_id = excluded.pack_id, version = excluded.version,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at`;
  }
});

export const resetSlot = Effect.fn("sprites.resetSlot")(function* (slot: string) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`delete from sprite_slot where slot = ${slot} returning slot`;
  return rows.length > 0;
});

/** The atlases no remaining pack names are returned, to be removed. */
export const removePack = Effect.fn("sprites.remove")(function* (id: string, version: number) {
  const sql = yield* SqlClient.SqlClient;
  const [inUse] = yield* sql`
    select 1 from sprite_slot where pack_id = ${id} and version = ${version} limit 1`;
  if (inUse) return "in-use" as const;
  const [row] = yield* sql<PackRow>`
    delete from sprite_pack where id = ${id} and version = ${version} returning *`;
  if (!row) return "not-found" as const;
  const kept = new Set(
    (yield* listPacks()).flatMap((pack) =>
      Object.values(pack.manifest.animations).map((animation) => animation.atlas),
    ),
  );
  return Object.values(toPack(row).manifest.animations)
    .map((animation) => animation.atlas)
    .filter((hash) => !kept.has(hash));
});

export const startUpload = Effect.fn("sprites.startUpload")(function* (id: string, actor: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    insert into sprite_upload (id, actor, outcome, created_at)
    values (${id}, ${actor}, null, ${Date.now()})`;
});

export const findUpload = Effect.fn("sprites.findUpload")(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ actor: string; outcome: string | null }>`
    select actor, outcome from sprite_upload where id = ${id}`;
  return row
    ? {
        actor: row.actor,
        outcome: row.outcome ? (JSON.parse(row.outcome) as UploadOutcome) : null,
      }
    : null;
});

export const decideUpload = Effect.fn("sprites.decideUpload")(function* (
  id: string,
  outcome: UploadOutcome,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update sprite_upload set outcome = ${JSON.stringify(outcome)}
    where id = ${id} and outcome is null`;
});

export const endUpload = Effect.fn("sprites.endUpload")(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`delete from sprite_upload where id = ${id}`;
});

/** Uploads whose request never came back to end them. */
export const forgetUploads = Effect.fn("sprites.forgetUploads")(function* (before: number) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`delete from sprite_upload where created_at < ${before}`;
});

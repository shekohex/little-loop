/**
 * Whether there is room for more. A household has a storage quota and a bound on
 * how much it may have on the way, and the server keeps a floor of free disk.
 *
 * Nothing is booked separately: an upload's job and an import's record are the
 * reservation, so failing or cancelling either gives the space back by itself.
 */
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";

export interface RoomLimits {
  /** What a household may hold unless an administrator gave it another quota. */
  readonly quotaBytes: number;
  /** New work is refused when free disk would fall under this. */
  readonly diskFloorBytes: number;
  /** What an import is counted as until its size is known. */
  readonly importMaxBytes: number;
}

export const defaultQuotaBytes = 20 * 1024 ** 3;
export const defaultDiskFloorBytes = 5 * 1024 ** 3;

export const householdLimits = {
  /** Files still arriving. */
  uploads: 5,
  /** Everything arriving, waiting or being worked on. */
  jobs: 20,
};

export type Refusal = "library-full" | "disk-full" | "disk-unknown" | "uploads-busy" | "jobs-busy";

/** A report older than this says nothing about the disk now. */
const diskStaleMs = 10 * 60_000;

/**
 * Work that just finished still counts, until what it stored is sure to show in
 * the library's own total.
 */
const settlingMs = 5_000;

/** Bytes set aside for one household, or with `null` for all of them. */
export const reservedBytes = Effect.fn("room.reserved")(function* (
  limits: RoomLimits,
  householdId: string | null,
) {
  const sql = yield* SqlClient.SqlClient;
  const recently = Date.now() - settlingMs;
  const only = householdId === null ? sql`1 = 1` : sql`job.household_id = ${householdId}`;
  const [uploads] = yield* sql<{ bytes: number }>`
    select coalesce(sum(source_bytes), 0) as bytes from job
    where ${only} and kind = 'ingest'
      and (state in ('receiving', 'queued', 'running')
        or (state = 'done' and updated_at > ${recently}))
      and not exists (
        select 1 from import where import.household_id = job.household_id
          and import.id = job.video_id)`;
  const owner = householdId === null ? sql`1 = 1` : sql`household_id = ${householdId}`;
  const [imports] = yield* sql<{ bytes: number }>`
    select coalesce(sum(coalesce(size_bytes, ${limits.importMaxBytes})), 0) as bytes from import
    where ${owner} and removed_at is null
      and (state in ('queued', 'downloading', 'processing')
        or (state = 'draft' and imported_at > ${recently}))`;
  return (uploads?.bytes ?? 0) + (imports?.bytes ?? 0);
});

export const quotaOf = Effect.fn("room.quota")(function* (limits: RoomLimits, householdId: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ bytes: number }>`
    select bytes from household_quota where household_id = ${householdId}`;
  return { quotaBytes: row?.bytes ?? limits.quotaBytes, customQuota: row !== undefined };
});

export const setQuota = Effect.fn("room.setQuota")(function* (
  householdId: string,
  bytes: number | null,
  actor: string,
) {
  const sql = yield* SqlClient.SqlClient;
  if (bytes === null) {
    yield* sql`delete from household_quota where household_id = ${householdId}`;
    return;
  }
  yield* sql`
    insert or replace into household_quota (household_id, bytes, updated_at, updated_by)
    values (${householdId}, ${bytes}, ${Date.now()}, ${actor})`;
});

export const saveDisk = Effect.fn("room.saveDisk")(function* (disk: {
  readonly freeBytes: number;
  readonly totalBytes: number;
}) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    insert or replace into server_disk (id, free_bytes, total_bytes, at)
    values (1, ${disk.freeBytes}, ${disk.totalBytes}, ${Date.now()})`;
});

const diskRoom = Effect.fn("room.disk")(function* (limits: RoomLimits, bytes: number) {
  const sql = yield* SqlClient.SqlClient;
  const [disk] = yield* sql<{ free_bytes: number; at: number }>`
    select free_bytes, at from server_disk where id = 1`;
  if (!disk || disk.at < Date.now() - diskStaleMs) return "disk-unknown" as const;
  const left = disk.free_bytes - (yield* reservedBytes(limits, null)) - bytes;
  return left < limits.diskFloorBytes ? ("disk-full" as const) : null;
});

/**
 * Why `bytes` more may not come in for this household, or `null`. `usedBytes`
 * is what its library already holds.
 */
export const refusal = Effect.fn("room.refusal")(function* (
  limits: RoomLimits,
  householdId: string,
  request: { readonly bytes: number; readonly usedBytes: number; readonly upload?: boolean },
) {
  const sql = yield* SqlClient.SqlClient;
  const [pending] = yield* sql<{ jobs: number; uploads: number }>`
    select count(*) as jobs, coalesce(sum(state = 'receiving'), 0) as uploads from job
    where household_id = ${householdId} and state in ('receiving', 'queued', 'running')`;
  if (request.upload && (pending?.uploads ?? 0) >= householdLimits.uploads) {
    return "uploads-busy" as const;
  }
  if ((pending?.jobs ?? 0) >= householdLimits.jobs) return "jobs-busy" as const;
  const { quotaBytes } = yield* quotaOf(limits, householdId);
  const held = request.usedBytes + (yield* reservedBytes(limits, householdId));
  if (held + request.bytes > quotaBytes) return "library-full" as const;
  return yield* diskRoom(limits, request.bytes);
});

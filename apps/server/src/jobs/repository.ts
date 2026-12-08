/**
 * The media processor's queue. A job is claimed with a token that opens that
 * job and nothing else; a processor that stops saying it is alive loses the job
 * to the next claim.
 */
import type { MediaFailure } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";

export type JobKind = "ingest" | "thumbnail" | "probe" | "download" | "sprites";
export type JobState = "receiving" | "queued" | "running" | "done" | "failed";

export interface JobKey {
  readonly householdId: string;
  readonly videoId: string;
  readonly kind: JobKind;
}

const leaseMs = 60_000;
const maxAttempts = 3;
/** Added before each further try. */
const backoffMs = 10_000;
/** A site that just refused a download is given longer before the next go. */
const blockedBackoffMs = 60_000;

interface Row {
  readonly household_id: string;
  readonly video_id: string;
  readonly kind: JobKind;
  readonly state: JobState;
  readonly source_bytes: number;
  readonly attempts: number;
  readonly lease: string | null;
  readonly claimed_at: number | null;
  readonly created_at: number;
  readonly generation: string | null;
}

const randomToken = () =>
  [...crypto.getRandomValues(new Uint8Array(32))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

/** Replaces any earlier job of this kind for the video. */
export const addJob = Effect.fn("jobs.add")(function* (
  key: JobKey,
  sourceBytes: number,
  /** Set while the source is still arriving: when to give up on it. */
  abandonAfterMs: number | null,
  /** For a thumbnail: which choice's files it works on. */
  generation: string | null = null,
) {
  const sql = yield* SqlClient.SqlClient;
  const now = Date.now();
  yield* sql`
    insert or replace into job (household_id, video_id, kind, state, source_bytes, attempts,
      lease, deadline, failure, detail, created_at, updated_at, generation)
    values (${key.householdId}, ${key.videoId}, ${key.kind},
      ${abandonAfterMs === null ? "queued" : "receiving"}, ${sourceBytes}, 0, null,
      ${abandonAfterMs === null ? null : now + abandonAfterMs}, null, null, ${now}, ${now},
      ${generation})`;
});

export const forgetJob = Effect.fn("jobs.forget")(function* (key: JobKey) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    delete from job
    where household_id = ${key.householdId} and video_id = ${key.videoId} and kind = ${key.kind}`;
});

/** Another part arrived. */
export const keepReceiving = Effect.fn("jobs.keepReceiving")(function* (
  key: JobKey,
  abandonAfterMs: number,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update job set deadline = ${Date.now() + abandonAfterMs}, updated_at = ${Date.now()}
    where household_id = ${key.householdId} and video_id = ${key.videoId} and kind = ${key.kind}
      and state = 'receiving'`;
});

export const queueJob = Effect.fn("jobs.queue")(function* (key: JobKey) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update job set state = 'queued', deadline = null, updated_at = ${Date.now()}
    where household_id = ${key.householdId} and video_id = ${key.videoId} and kind = ${key.kind}
      and state = 'receiving'`;
});

export const forgetVideo = Effect.fn("jobs.forgetVideo")(function* (
  householdId: string,
  videoId: string,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`delete from job where household_id = ${householdId} and video_id = ${videoId}`;
});

/** Uploads nobody came back to. They are forgotten here; the caller cleans up. */
export const takeAbandoned = Effect.fn("jobs.takeAbandoned")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<Row>`
    delete from job where state = 'receiving' and deadline < ${Date.now()} returning *`;
  return rows.map((row) => ({ householdId: row.household_id, videoId: row.video_id }));
});

export type Claim =
  | { readonly type: "job"; readonly key: JobKey; readonly token: string; readonly bytes: number }
  /** It was tried too often. The caller settles what it was for. */
  | { readonly type: "exhausted"; readonly key: JobKey; readonly generation: string | null }
  | null;

export const claimJob = Effect.fn("jobs.claim")(function* (kind: JobKind) {
  const sql = yield* SqlClient.SqlClient;
  const now = Date.now();
  // One household's links are looked at and fetched one at a time, so it cannot
  // hold up everyone else's.
  const oneEach = kind === "probe" || kind === "download";
  const [row] = yield* sql<Row>`
    select * from job as next where kind = ${kind}
      and ((state = 'queued' and not_before <= ${now}) or (state = 'running' and deadline < ${now}))
      and (${oneEach ? 0 : 1} = 1 or not exists (
        select 1 from job as other where other.kind = next.kind
          and other.household_id = next.household_id and other.video_id != next.video_id
          and other.state = 'running' and other.deadline >= ${now}))
    order by created_at limit 1`;
  if (!row) return null;
  const key: JobKey = { householdId: row.household_id, videoId: row.video_id, kind };
  const where = sql`household_id = ${row.household_id} and video_id = ${row.video_id}
    and kind = ${kind}`;
  if (row.attempts >= maxAttempts) {
    yield* sql`
      update job set state = 'failed', lease = null, failure = coalesce(failure, 'internal'),
        updated_at = ${now}
      where ${where}`;
    return { type: "exhausted", key, generation: row.generation } as const;
  }
  const token = randomToken();
  yield* sql`
    update job set state = 'running', lease = ${token}, deadline = ${now + leaseMs},
      claimed_at = ${now}, attempts = attempts + 1, updated_at = ${now}
    where ${where}`;
  return { type: "job", key, token, bytes: row.source_bytes } as const;
});

/** `null` unless this token owns the job. Holding it also extends it. */
export const holdLease = Effect.fn("jobs.holdLease")(function* (key: JobKey, token: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<Row>`
    update job set deadline = ${Date.now() + leaseMs}, updated_at = ${Date.now()}
    where household_id = ${key.householdId} and video_id = ${key.videoId} and kind = ${key.kind}
      and state = 'running' and lease = ${token}
    returning *`;
  return row
    ? {
        claimedAt: row.claimed_at ?? Date.now(),
        requestedAt: row.created_at,
        generation: row.generation,
      }
    : null;
});

export const finishJob = Effect.fn("jobs.finish")(function* (key: JobKey, token: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update job set state = 'done', lease = null, deadline = null, updated_at = ${Date.now()}
    where household_id = ${key.householdId} and video_id = ${key.videoId} and kind = ${key.kind}
      and lease = ${token}`;
});

/** `queued` when it will be tried again, `failed` when this was the end. */
export const failJob = Effect.fn("jobs.fail")(function* (
  key: JobKey,
  token: string,
  failure: MediaFailure | string,
  detail: string,
  retry: boolean,
) {
  const sql = yield* SqlClient.SqlClient;
  const wait = key.kind === "download" && failure === "provider" ? blockedBackoffMs : backoffMs;
  const rows = yield* sql<Row>`
    update job set
      state = case when ${retry ? 1 : 0} = 1 and attempts < ${maxAttempts}
        then 'queued' else 'failed' end,
      not_before = ${Date.now()} + attempts * ${wait},
      lease = null, deadline = null, failure = ${failure}, detail = ${detail},
      updated_at = ${Date.now()}
    where household_id = ${key.householdId} and video_id = ${key.videoId} and kind = ${key.kind}
      and lease = ${token}
    returning *`;
  return rows[0]?.state ?? null;
});

export const unfinished = Effect.fn("jobs.unfinished")(function* (
  householdId: string,
  videoId: string,
) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`
    select 1 from job where household_id = ${householdId} and video_id = ${videoId}
      and state in ('receiving', 'queued', 'running') limit 1`;
  return rows.length > 0;
});

export const jobState = Effect.fn("jobs.state")(function* (key: JobKey) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<Row>`
    select * from job
    where household_id = ${key.householdId} and video_id = ${key.videoId} and kind = ${key.kind}`;
  return row?.state ?? null;
});

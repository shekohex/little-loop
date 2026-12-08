/** The durable list of multipart uploads that are open in the object store. */
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";

export interface OpenMultipart {
  readonly uploadId: string;
  readonly householdId: string;
  readonly videoId: string;
  readonly createdAt: number;
}

interface Row {
  readonly upload_id: string;
  readonly household_id: string;
  readonly video_id: string;
  readonly created_at: number;
}

const toOpen = (row: Row): OpenMultipart => ({
  uploadId: row.upload_id,
  householdId: row.household_id,
  videoId: row.video_id,
  createdAt: row.created_at,
});

export const record = Effect.fn("multipart.record")(function* (
  householdId: string,
  videoId: string,
  uploadId: string,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    insert or replace into multipart (upload_id, household_id, video_id, created_at)
    values (${uploadId}, ${householdId}, ${videoId}, ${Date.now()})`;
});

export const forget = Effect.fn("multipart.forget")(function* (uploadId: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`delete from multipart where upload_id = ${uploadId}`;
});

export const ofVideo = Effect.fn("multipart.ofVideo")(function* (
  householdId: string,
  videoId: string,
) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<Row>`
    select * from multipart where household_id = ${householdId} and video_id = ${videoId}`;
  return rows.map(toOpen);
});

export const openedBefore = Effect.fn("multipart.openedBefore")(function* (before: number) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<Row>`select * from multipart where created_at < ${before}`;
  return rows.map(toOpen);
});

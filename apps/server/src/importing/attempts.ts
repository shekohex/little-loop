/** When the processor took up an import, and how each go ended. */
import type { ImportAttempt } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";
import type { JobKey } from "../jobs/repository.ts";

export const endAttempt = Effect.fn("attempts.end")(function* (
  householdId: string,
  importId: string,
  outcome: "ok" | "failed" | "stopped",
  result: {
    readonly failure?: string | null;
    readonly provider?: string | null;
    readonly detail?: string | null;
  } = {},
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update import_attempt set outcome = ${outcome}, ended_at = ${Date.now()},
      failure = ${result.failure ?? null}, provider = ${result.provider ?? null},
      detail = ${result.detail ?? null}
    where household_id = ${householdId} and import_id = ${importId} and outcome = 'running'`;
});

export const startAttempt = Effect.fn("attempts.start")(function* (key: JobKey) {
  const sql = yield* SqlClient.SqlClient;
  // One that was never answered: its lease ran out.
  yield* endAttempt(key.householdId, key.videoId, "stopped");
  yield* sql`
    insert into import_attempt (household_id, import_id, kind, started_at)
    values (${key.householdId}, ${key.videoId}, ${key.kind}, ${Date.now()})`;
});

export const listAttempts = Effect.fn("attempts.list")(function* (
  householdId: string,
  importId: string,
) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{
    kind: ImportAttempt["kind"];
    started_at: number;
    ended_at: number | null;
    outcome: ImportAttempt["outcome"];
    failure: string | null;
    provider: string | null;
    detail: string | null;
  }>`
    select * from import_attempt
    where household_id = ${householdId} and import_id = ${importId} order by id`;
  return rows
    .map(
      (row, index): ImportAttempt => ({
        number: index + 1,
        kind: row.kind,
        startedAt: row.started_at,
        endedAt: row.ended_at,
        outcome: row.outcome,
        failure: row.failure,
        provider: row.provider,
        detail: row.detail,
      }),
    )
    .reverse();
});

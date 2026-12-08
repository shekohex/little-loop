/** Imports across every household, as the server administrator sees them. */
import type { AdminImport } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";
import { forgetVideo } from "../jobs/repository.ts";
import { endAttempt } from "./attempts.ts";
import { findImport, type ImportRow, importLimits, requeue, toImport } from "./repository.ts";

/** Nothing about another go would change these. */
const hopeless: ReadonlyArray<string> = [
  "unsupported-link",
  "unsafe-link",
  "no-video",
  "too-long",
  "too-large",
];

const cancellable: ReadonlyArray<string> = [
  "probing",
  "ready",
  "queued",
  "downloading",
  "processing",
];

/**
 * Cookies or a proxy set since may change what a site answers, so the
 * administrator may retry more than a parent, still a bounded number of times.
 */
const adminMayRetry = (row: ImportRow) =>
  row.state === "failed" &&
  row.removed_at === null &&
  row.source !== null &&
  row.retries < importLimits.retries &&
  !hopeless.includes(row.failure ?? "internal");

export const toAdminImport = (row: ImportRow): AdminImport => ({
  ...toImport(row),
  householdId: row.household_id,
  provider: row.provider,
  detail: row.detail || null,
  retries: row.retries,
  dismissed: row.removed_at !== null,
  canRetry: adminMayRetry(row),
  canCancel: row.removed_at === null && cancellable.includes(row.state),
});

export interface ImportFilter {
  /** A state, or `active` for every unfinished one. */
  readonly state?: string | undefined;
  readonly householdId?: string | undefined;
}

export const adminImports = Effect.fn("imports.admin")(function* (
  filter: ImportFilter,
  limit: number,
) {
  const sql = yield* SqlClient.SqlClient;
  const where = [
    ...(filter.householdId ? [sql`household_id = ${filter.householdId}`] : []),
    ...(filter.state === "active"
      ? [sql`removed_at is null and ${sql.in("state", cancellable)}`]
      : filter.state
        ? [sql`state = ${filter.state}`]
        : []),
  ];
  const rows = yield* sql<ImportRow>`
    select * from import where ${where.length > 0 ? sql.and(where) : sql`1 = 1`}
    order by updated_at desc, id limit ${limit}`;
  return rows.map(toAdminImport);
});

export const adminRetry = Effect.fn("imports.adminRetry")(function* (
  householdId: string,
  id: string,
) {
  const row = yield* findImport(householdId, id);
  if (!row) return "not-found" as const;
  if (!adminMayRetry(row)) return "not-retryable" as const;
  yield* requeue(row);
  return "ok" as const;
});

/** Stops it where it is. The parents see why, and may try again. */
export const adminCancel = Effect.fn("imports.adminCancel")(function* (
  householdId: string,
  id: string,
) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* findImport(householdId, id);
  if (!row) return "not-found" as const;
  if (!toAdminImport(row).canCancel) return "not-ready" as const;
  yield* sql`
    update import set state = 'failed', failure = 'cancelled', detail = null, progress = null,
      has_preview = 0, updated_at = ${Date.now()}
    where household_id = ${householdId} and id = ${id}`;
  // A processor still working on it is refused from now on.
  yield* forgetVideo(householdId, id);
  yield* endAttempt(householdId, id, "stopped", { failure: "cancelled" });
  return "ok" as const;
});

const periodDays = 30;

export const importSummary = Effect.fn("imports.summary")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const since = Date.now() - periodDays * 24 * 60 * 60_000;
  const [succeeded] = yield* sql<{ count: number }>`
    select count(*) as count from import where imported_at > ${since}`;
  const [failed] = yield* sql<{ count: number }>`
    select count(*) as count from import
    where state = 'failed' and failure != 'cancelled' and updated_at > ${since}`;
  // `receiving` is a parent still sending a file, not work waiting for us.
  const jobs = yield* sql<{ state: string; count: number }>`
    select state, count(*) as count from job where state in ('queued', 'running') group by state`;
  const failures = yield* sql<ImportRow>`
    select * from import where state = 'failed' and failure != 'cancelled'
    order by updated_at desc limit 5`;
  const count = (state: string) => jobs.find((row) => row.state === state)?.count ?? 0;
  return {
    imports: {
      periodDays,
      succeeded: succeeded?.count ?? 0,
      failed: failed?.count ?? 0,
      queued: count("queued"),
      running: count("running"),
    },
    recentFailures: failures.map(toAdminImport),
  };
});

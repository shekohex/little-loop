/**
 * Import records, in the same object as the job queue so that a state and the
 * job that moves it on always change together.
 */
import {
  type ContentLanguage,
  type Import,
  type ImportFailure,
  type ImportSource,
  type ImportState,
  type MediaFailure,
  retryableImportFailures,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";
import { addJob, type JobKey } from "../jobs/repository.ts";
import { endAttempt } from "./attempts.ts";
import type { Link } from "./link.ts";

/** Per household: how much may be going on at once. */
export const importLimits = {
  /** Confirmed and not finished. */
  active: 5,
  /** Being looked at. */
  checking: 3,
  /** Links added in an hour, which is what the sites see of us. */
  hourly: 60,
  /** How often a parent may ask for one failed import again. */
  retries: 5,
};

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

export interface ImportRow {
  readonly household_id: string;
  readonly id: string;
  readonly source: ImportSource | null;
  readonly ref: string | null;
  readonly url: string;
  readonly canonical_url: string | null;
  readonly provider: string | null;
  readonly detail: string | null;
  readonly content_language: ContentLanguage;
  readonly state: ImportState;
  readonly failure: ImportFailure | null;
  readonly title: string | null;
  readonly duration_ms: number | null;
  readonly size_bytes: number | null;
  readonly has_preview: number;
  readonly progress: number | null;
  readonly retries: number;
  readonly confirmed_at: number | null;
  readonly removed_at: number | null;
  readonly created_at: number;
  readonly updated_at: number;
}

export const toImport = (row: ImportRow): Import => ({
  id: row.id,
  source: row.source,
  url: row.url,
  state: row.state,
  failure: row.failure,
  title: row.title,
  durationMs: row.duration_ms,
  hasPreview: row.has_preview === 1,
  progress: row.state === "downloading" ? row.progress : null,
  canRetry:
    row.state === "failed" &&
    row.source !== null &&
    row.retries < importLimits.retries &&
    retryableImportFailures.includes(row.failure ?? "internal"),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** What the processor learned about a link, all of it optional. */
export interface Found {
  readonly title: string | null;
  readonly durationMs: number | null;
  readonly canonicalUrl: string | null;
  readonly provider: string;
  readonly sizeBytes: number | null;
}

const ofJob = (failure: MediaFailure | ImportFailure): ImportFailure =>
  failure === "unsupported-format" || failure === "damaged" ? "format" : failure;

export const findImport = Effect.fn("imports.find")(function* (householdId: string, id: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<ImportRow>`
    select * from import where household_id = ${householdId} and id = ${id}`;
  return row ?? null;
});

/** One the parents can still see. */
export const visibleImport = Effect.fn("imports.visible")(function* (
  householdId: string,
  id: string,
) {
  const row = yield* findImport(householdId, id);
  return row && row.removed_at === null ? row : null;
});

export const listImports = Effect.fn("imports.list")(function* (householdId: string) {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql<ImportRow>`
    select * from import where household_id = ${householdId} and removed_at is null
    order by created_at desc, id limit 50`;
});

/** Which of a household's videos came from a link, and from where. */
export const importSourcesOf = Effect.fn("imports.sources")(function* (householdId: string) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ id: string; source: ImportSource }>`
    select id, source from import
    where household_id = ${householdId} and imported_at is not null and source is not null`;
  return Object.fromEntries(rows.map((row) => [row.id, row.source]));
});

const count = Effect.fn("imports.count")(function* (
  householdId: string,
  states: ReadonlyArray<ImportState>,
) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ count: number }>`
    select count(*) as count from import
    where household_id = ${householdId} and removed_at is null
      and ${sql.in("state", states)}`;
  return row?.count ?? 0;
});

const activeStates = ["queued", "downloading", "processing"] as const;

const ongoing = ["probing", "ready", ...activeStates] as const;

export const createImport = Effect.fn("imports.create")(function* (
  householdId: string,
  link: Link,
  contentLanguage: ContentLanguage,
) {
  const sql = yield* SqlClient.SqlClient;
  const now = Date.now();
  if (link.ok) {
    // Pasting the same link twice does not import it twice.
    const [same] = yield* sql<ImportRow>`
      select * from import
      where household_id = ${householdId} and source = ${link.source} and ref = ${link.ref}
        and removed_at is null and ${sql.in("state", ongoing)}`;
    if (same) return same;
    if ((yield* count(householdId, ["probing"])) >= importLimits.checking) {
      return "too-many-checks" as const;
    }
  }
  const [recent] = yield* sql<{ count: number }>`
    select count(*) as count from import
    where household_id = ${householdId} and created_at > ${now - hour}`;
  if ((recent?.count ?? 0) >= importLimits.hourly) return "too-many-checks" as const;

  const id = crypto.randomUUID();
  // A link we will not follow is still recorded, with why.
  yield* sql`
    insert into import (household_id, id, source, ref, url, content_language, state, failure,
      created_at, updated_at)
    values (${householdId}, ${id}, ${link.ok ? link.source : null}, ${link.ok ? link.ref : null},
      ${link.url}, ${contentLanguage}, ${link.ok ? "probing" : "failed"},
      ${link.ok ? null : link.failure}, ${now}, ${now})`;
  if (link.ok) yield* addJob({ householdId, videoId: id, kind: "probe" }, 0, null);
  return (yield* findImport(householdId, id)) as ImportRow;
});

/** The parent's explicit "Import video". Saying it twice changes nothing. */
export const startImport = Effect.fn("imports.start")(function* (householdId: string, id: string) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* visibleImport(householdId, id);
  if (!row) return "not-found" as const;
  if (activeStates.includes(row.state as (typeof activeStates)[number]) || row.state === "draft") {
    return row;
  }
  if (row.state !== "ready") return "not-ready" as const;
  if ((yield* count(householdId, activeStates)) >= importLimits.active) return "busy" as const;
  const now = Date.now();
  yield* sql`
    update import set state = 'queued', confirmed_at = ${now}, updated_at = ${now}
    where household_id = ${householdId} and id = ${id}`;
  yield* addJob({ householdId, videoId: id, kind: "download" }, 0, null);
  return (yield* findImport(householdId, id)) as ImportRow;
});

/** The download if the parent had confirmed it, otherwise the look. */
export const requeue = Effect.fn("imports.requeue")(function* (row: ImportRow) {
  const sql = yield* SqlClient.SqlClient;
  const confirmed = row.confirmed_at !== null;
  const { household_id: householdId, id } = row;
  yield* sql`
    update import set state = ${confirmed ? "queued" : "probing"}, failure = null, detail = null,
      progress = null, retries = retries + 1, updated_at = ${Date.now()}
    where household_id = ${householdId} and id = ${id}`;
  yield* addJob({ householdId, videoId: id, kind: confirmed ? "download" : "probe" }, 0, null);
});

/** Again from where it makes sense: the look, or the whole download. */
export const retryImport = Effect.fn("imports.retry")(function* (householdId: string, id: string) {
  const row = yield* visibleImport(householdId, id);
  if (!row) return "not-found" as const;
  if (!toImport(row).canRetry) return "not-ready" as const;
  const confirmed = row.confirmed_at !== null;
  if (confirmed && (yield* count(householdId, activeStates)) >= importLimits.active) {
    return "busy" as const;
  }
  if (!confirmed && (yield* count(householdId, ["probing"])) >= importLimits.checking) {
    return "too-many-checks" as const;
  }
  yield* requeue(row);
  return (yield* findImport(householdId, id)) as ImportRow;
});

/** Out of the parents' sight, and nothing more is done for it. */
export const removeImport = Effect.fn("imports.remove")(function* (
  householdId: string,
  id: string,
) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* visibleImport(householdId, id);
  if (!row) return null;
  yield* sql`
    update import set removed_at = ${Date.now()}, has_preview = 0
    where household_id = ${householdId} and id = ${id}`;
  return row;
});

export const failImport = Effect.fn("imports.fail")(function* (
  householdId: string,
  id: string,
  failure: MediaFailure | ImportFailure,
  detail: string,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update import set state = 'failed', failure = ${ofJob(failure)}, detail = ${detail},
      progress = null, updated_at = ${Date.now()}
    where household_id = ${householdId} and id = ${id} and state != 'draft'`;
});

const record = Effect.fn("imports.record")(function* (key: JobKey, found: Found) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update import set
      title = coalesce(${found.title}, title),
      duration_ms = coalesce(${found.durationMs}, duration_ms),
      canonical_url = coalesce(${found.canonicalUrl}, canonical_url),
      size_bytes = coalesce(${found.sizeBytes}, size_bytes),
      provider = ${found.provider}, updated_at = ${Date.now()}
    where household_id = ${key.householdId} and id = ${key.videoId}`;
});

/** The look succeeded: wait for the parent. */
export const probed = Effect.fn("imports.probed")(function* (
  key: JobKey,
  found: Found,
  hasPreview: boolean,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* record(key, found);
  yield* sql`
    update import set state = 'ready', has_preview = ${hasPreview ? 1 : 0}
    where household_id = ${key.householdId} and id = ${key.videoId} and state = 'probing'`;
});

/** The file is staged: prepare it like any upload. */
export const downloaded = Effect.fn("imports.downloaded")(function* (
  key: JobKey,
  found: Found,
  bytes: number,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* record(key, found);
  const moved = yield* sql`
    update import set state = 'processing', size_bytes = ${bytes}, progress = null
    where household_id = ${key.householdId} and id = ${key.videoId} and state = 'downloading'
    returning id`;
  // Cancelled meanwhile: nothing more is done for it.
  if (moved.length > 0) yield* addJob({ ...key, kind: "ingest" }, bytes, null);
});

/** `false` if it was discarded or cancelled while being prepared: the video must go. */
export const imported = Effect.fn("imports.imported")(function* (householdId: string, id: string) {
  const sql = yield* SqlClient.SqlClient;
  const now = Date.now();
  yield* sql`
    update import set state = 'draft', failure = null, progress = null, has_preview = 0,
      imported_at = ${now}, updated_at = ${now}
    where household_id = ${householdId} and id = ${id} and state = 'processing'`;
  return (yield* visibleImport(householdId, id))?.state === "draft";
});

/**
 * What has waited too long, so nothing can look busy for ever: looks nobody
 * answered, and work nothing has touched in an hour. Looks the parent never
 * confirmed are forgotten after a day. The caller removes their files.
 */
export const sweepImports = Effect.fn("imports.sweep")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const now = Date.now();
  const stuck = yield* sql<ImportRow>`
    update import set state = 'failed', failure = 'timeout', progress = null, updated_at = ${now}
    where removed_at is null and (
      (state = 'probing' and updated_at < ${now - 5 * minute})
      or (state in ('downloading', 'processing') and updated_at < ${now - hour}
        and not exists (
          select 1 from job where job.household_id = import.household_id
            and job.video_id = import.id and job.state = 'queued'))
    )
    returning *`;
  for (const row of stuck) {
    yield* sql`
      delete from job where household_id = ${row.household_id} and video_id = ${row.id}`;
    yield* endAttempt(row.household_id, row.id, "failed", { failure: "timeout" });
  }
  const stale = yield* sql<ImportRow>`
    update import set removed_at = ${now}, has_preview = 0
    where removed_at is null and state = 'ready' and updated_at < ${now - day}
    returning *`;
  // The history is bounded too.
  const forgotten = yield* sql<ImportRow>`
    delete from import where removed_at is not null and removed_at < ${now - 90 * day}
    returning *`;
  for (const row of forgotten) {
    yield* sql`
      delete from import_attempt where household_id = ${row.household_id} and import_id = ${row.id}`;
  }
  return [...stuck, ...stale].map((row) => ({ householdId: row.household_id, id: row.id }));
});

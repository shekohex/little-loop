/**
 * Who changed what, and when. Rows are only ever added: the table's triggers
 * refuse anything else. Details never carry a secret value.
 */
import type { AuditEntry, AuditPage } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";

export const audit = Effect.fn("audit.add")(function* (
  actor: string,
  action: string,
  target: string,
  detail: string | null = null,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    INSERT INTO admin_audit (actor_email, action, target, detail, at)
    VALUES (${actor}, ${action}, ${target}, ${detail}, ${Date.now()})`;
});

/** For what is done over and over, such as watching a video: one entry an hour. */
export const auditHourly = Effect.fn("audit.addHourly")(function* (
  actor: string,
  action: string,
  target: string,
  detail: string | null = null,
) {
  const sql = yield* SqlClient.SqlClient;
  const [recent] = yield* sql`
    SELECT 1 FROM admin_audit
    WHERE actor_email = ${actor} AND action = ${action} AND target = ${target}
      AND at > ${Date.now() - 60 * 60_000} LIMIT 1`;
  if (!recent) yield* audit(actor, action, target, detail);
});

export interface AuditFilter {
  readonly actor?: string | undefined;
  readonly action?: string | undefined;
  /** Text anywhere in the target or the detail. */
  readonly q?: string | undefined;
  /** Only entries older than this id. */
  readonly before?: number | undefined;
}

const pageSize = 50;

export const auditPage = Effect.fn("audit.page")(function* (filter: AuditFilter) {
  const sql = yield* SqlClient.SqlClient;
  const where = [
    ...(filter.actor ? [sql`actor_email = ${filter.actor}`] : []),
    ...(filter.action ? [sql`action = ${filter.action}`] : []),
    ...(filter.q
      ? [sql`instr(lower(target || ' ' || coalesce(detail, '')), ${filter.q.toLowerCase()}) > 0`]
      : []),
    ...(filter.before ? [sql`id < ${filter.before}`] : []),
  ];
  const rows = yield* sql<{
    id: number;
    actor_email: string;
    action: string;
    target: string;
    detail: string | null;
    at: number;
  }>`SELECT * FROM admin_audit WHERE ${where.length > 0 ? sql.and(where) : sql`1 = 1`}
     ORDER BY id DESC LIMIT ${pageSize + 1}`;
  const entries = rows.slice(0, pageSize).map(
    (row): AuditEntry => ({
      id: row.id,
      actor: row.actor_email,
      action: row.action,
      target: row.target,
      detail: row.detail,
      at: row.at,
    }),
  );
  const actors = yield* sql<{ value: string }>`
    SELECT DISTINCT actor_email AS value FROM admin_audit ORDER BY value`;
  const actions = yield* sql<{ value: string }>`
    SELECT DISTINCT action AS value FROM admin_audit ORDER BY value`;
  return {
    entries,
    next: rows.length > pageSize ? (entries.at(-1)?.id ?? null) : null,
    actors: actors.map((row) => row.value),
    actions: actions.map((row) => row.value),
  } satisfies AuditPage;
});

import type { LibrarySummary } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";

export interface MediaRecord {
  readonly id: string;
  /** Key in the Media bucket. */
  readonly storageKey: string;
  readonly contentType: string;
}

const ensureHousehold = Effect.fn("library.ensureHousehold")(function* (householdId: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    insert into household (id, name, created_at) values (${householdId}, '', ${Date.now()})
    on conflict (id) do nothing`;
});

export const summary = Effect.fn("library.summary")(function* (
  householdId: string,
  schemaVersion: number,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* ensureHousehold(householdId);
  const [household] = yield* sql<{ name: string }>`
    select name from household where id = ${householdId}`;
  const [media] = yield* sql<{ count: number }>`select count(*) as count from media`;
  return {
    householdId,
    name: household?.name ?? "",
    schemaVersion,
    mediaCount: media?.count ?? 0,
  } satisfies LibrarySummary;
});

export const rename = Effect.fn("library.rename")(function* (householdId: string, name: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* ensureHousehold(householdId);
  yield* sql`update household set name = ${name} where id = ${householdId}`;
});

export const findMedia = Effect.fn("library.findMedia")(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ id: string; storage_key: string; content_type: string }>`
    select id, storage_key, content_type from media where id = ${id}`;
  return row === undefined
    ? null
    : ({
        id: row.id,
        storageKey: row.storage_key,
        contentType: row.content_type,
      } satisfies MediaRecord);
});

export const putMedia = Effect.fn("library.putMedia")(function* (media: MediaRecord) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    insert into media (id, storage_key, content_type, created_at)
    values (${media.id}, ${media.storageKey}, ${media.contentType}, ${Date.now()})
    on conflict (id) do update set
      storage_key = excluded.storage_key, content_type = excluded.content_type`;
});

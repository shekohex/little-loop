import type { Album, ChildProfile, Household } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";

export interface MediaRecord {
  readonly id: string;
  /** Key in the Media bucket. */
  readonly storageKey: string;
  readonly contentType: string;
}

/** MVP households have one child profile. */
const childId = "child";

const ensureHousehold = Effect.fn("library.ensureHousehold")(function* (householdId: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    insert into household (id, name, created_at) values (${householdId}, '', ${Date.now()})
    on conflict (id) do nothing`;
});

export const household = Effect.fn("library.household")(function* (householdId: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* ensureHousehold(householdId);
  const [row] = yield* sql<{ child_setup_at: number | null }>`
    select child_setup_at from household where id = ${householdId}`;
  const [child] = yield* sql<{ display_name: string | null; avatar: ChildProfile["avatar"] }>`
    select display_name, avatar from child_profile where id = ${childId}`;
  return {
    id: householdId,
    childSetupDone: row?.child_setup_at != null,
    child: child === undefined ? null : { name: child.display_name, avatar: child.avatar },
  } satisfies Household;
});

export const saveChild = Effect.fn("library.saveChild")(function* (
  householdId: string,
  profile: ChildProfile | null,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* ensureHousehold(householdId);
  // Skipping never removes a profile that is already there.
  if (profile) {
    yield* sql`
      insert into child_profile (id, display_name, avatar, updated_at)
      values (${childId}, ${profile.name || null}, ${profile.avatar}, ${Date.now()})
      on conflict (id) do update set
        display_name = excluded.display_name, avatar = excluded.avatar,
        updated_at = excluded.updated_at`;
  }
  yield* sql`
    update household set child_setup_at = coalesce(child_setup_at, ${Date.now()})
    where id = ${householdId}`;
  return yield* household(householdId);
});

export const albums = Effect.fn("library.albums")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{
    id: string;
    artwork: Album["artwork"];
    label_ar: string | null;
    label_en: string | null;
  }>`select id, artwork, label_ar, label_en from album order by position, created_at`;
  return rows.map(
    (row): Album => ({
      key: row.id,
      artwork: row.artwork,
      labels: { "ar-EG": row.label_ar ?? undefined, en: row.label_en ?? undefined },
    }),
  );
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

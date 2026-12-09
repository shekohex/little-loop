import {
  type AlbumAudience,
  type Child,
  type ChildProfile,
  defaultMotion,
  type Household,
  type HouseholdEntitlement,
  type MotionSettings,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";

interface ChildRow {
  readonly id: string;
  readonly display_name: string | null;
  readonly avatar: ChildProfile["avatar"];
}

const toChild = (row: ChildRow): Child => ({
  id: row.id,
  name: row.display_name,
  avatar: row.avatar,
});

/**
 * The first child is the one the one-child server called `child`, then anyone
 * added since, in the order they were added.
 */
export const children = Effect.fn("library.children")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<ChildRow>`
    select id, display_name, avatar from child_profile order by created_at, id`;
  return rows.map(toChild);
});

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
  const [child] = yield* children();
  return {
    id: householdId,
    childSetupDone: row?.child_setup_at != null,
    child: child === undefined ? null : { name: child.name, avatar: child.avatar },
  } satisfies Household;
});

const insertChild = Effect.fn("library.insertChild")(function* (profile: ChildProfile) {
  const sql = yield* SqlClient.SqlClient;
  const id = crypto.randomUUID();
  const now = Date.now();
  yield* sql`
    insert into child_profile (id, display_name, avatar, created_at, updated_at)
    values (${id}, ${profile.name?.trim() || null}, ${profile.avatar}, ${now}, ${now})`;
  return { id, name: profile.name?.trim() || null, avatar: profile.avatar } satisfies Child;
});

export const saveChild = Effect.fn("library.saveChild")(function* (
  householdId: string,
  profile: ChildProfile | null,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* ensureHousehold(householdId);
  // Skipping never removes a profile that is already there. Setup edits the first
  // child, or makes one; the others are the Children screen's.
  if (profile) {
    const [first] = yield* children();
    if (first) {
      yield* sql`
        update child_profile set display_name = ${profile.name || null},
          avatar = ${profile.avatar}, updated_at = ${Date.now()}
        where id = ${first.id}`;
    } else {
      yield* insertChild(profile);
    }
  }
  yield* sql`
    update household set child_setup_at = coalesce(child_setup_at, ${Date.now()})
    where id = ${householdId}`;
  return yield* household(householdId);
});

export const motion = Effect.fn("library.motion")(function* (householdId: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ motion: string | null }>`
    select motion from household where id = ${householdId}`;
  // A switch added later starts on its default.
  return {
    ...defaultMotion,
    ...(row?.motion ? (JSON.parse(row.motion) as Partial<MotionSettings>) : {}),
  } satisfies MotionSettings;
});

export const saveMotion = Effect.fn("library.saveMotion")(function* (
  householdId: string,
  settings: MotionSettings,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* ensureHousehold(householdId);
  yield* sql`update household set motion = ${JSON.stringify(settings)} where id = ${householdId}`;
  return yield* motion(householdId);
});

export const addChild = Effect.fn("library.addChild")(function* (
  householdId: string,
  profile: ChildProfile,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* ensureHousehold(householdId);
  const child = yield* insertChild(profile);
  yield* sql`
    update household set child_setup_at = coalesce(child_setup_at, ${Date.now()})
    where id = ${householdId}`;
  return child;
});

/** `null` if there is no such child. */
export const updateChild = Effect.fn("library.updateChild")(function* (
  id: string,
  profile: ChildProfile,
) {
  const sql = yield* SqlClient.SqlClient;
  const name = profile.name?.trim() || null;
  const rows = yield* sql<{ id: string }>`
    update child_profile set display_name = ${name}, avatar = ${profile.avatar},
      updated_at = ${Date.now()}
    where id = ${id} returning id`;
  return rows.length === 0 ? null : ({ id, name, avatar: profile.avatar } satisfies Child);
});

/**
 * Their profile and their place in the albums' audiences go. An album that was only
 * for them stays limited, so it does not open to the others by itself; a parent
 * chooses who sees it again. Videos and albums are never touched.
 */
export const removeChild = Effect.fn("library.removeChild")(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ id: string }>`delete from child_profile where id = ${id} returning id`;
  if (rows.length === 0) return false;
  yield* sql`delete from album_child where child_id = ${id}`;
  return true;
});

/** Albums limited to some children: `albumKey → childIds`. The others are for everyone. */
export const audience = Effect.fn("library.audience")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const limited = yield* sql<{ id: string }>`select id from album where restricted = 1`;
  const links = yield* sql<{ album_id: string; child_id: string }>`
    select album_id, child_id from album_child`;
  const result: Record<string, string[]> = {};
  for (const { id } of limited) result[id] = [];
  for (const { album_id, child_id } of links) result[album_id]?.push(child_id);
  return result satisfies AlbumAudience;
});

/** An empty list makes the album visible to every child again. `null` if it does not exist. */
export const saveAudience = Effect.fn("library.saveAudience")(function* (
  key: string,
  childIds: ReadonlyArray<string>,
) {
  const sql = yield* SqlClient.SqlClient;
  const [album] = yield* sql<{ id: string }>`select id from album where id = ${key}`;
  if (!album) return null;
  const known = new Set((yield* children()).map((child) => child.id));
  const wanted = [...new Set(childIds)].filter((id) => known.has(id));
  yield* sql`delete from album_child where album_id = ${key}`;
  yield* sql`update album set restricted = ${wanted.length > 0 ? 1 : 0} where id = ${key}`;
  for (const id of wanted) {
    yield* sql`insert into album_child (album_id, child_id) values (${key}, ${id})`;
  }
  return true;
});

/**
 * The household's unlock, as the parents' apps told it. Only a yes or a no is kept,
 * per parent, with when: never a purchase token or order id. Honest-client trust:
 * the server cannot see Google Play, and the code is open source anyway.
 */
export const entitlement = Effect.fn("library.entitlement")(function* (userId: string) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ user_id: string }>`select user_id from household_unlock`;
  const mine = rows.some((row) => row.user_id === userId);
  return {
    unlocked: rows.length > 0,
    mine,
    others: rows.some((row) => row.user_id !== userId),
  } satisfies HouseholdEntitlement;
});

/** Sets or clears this parent's own mark. Nobody can clear another parent's. */
export const saveEntitlement = Effect.fn("library.saveEntitlement")(function* (
  userId: string,
  unlocked: boolean,
) {
  const sql = yield* SqlClient.SqlClient;
  if (unlocked) {
    yield* sql`
      insert into household_unlock (user_id, marked_at) values (${userId}, ${Date.now()})
      on conflict (user_id) do nothing`;
  } else {
    yield* sql`delete from household_unlock where user_id = ${userId}`;
  }
  return yield* entitlement(userId);
});

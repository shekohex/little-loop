import {
  type ChildProfile,
  defaultMotion,
  type Household,
  type MotionSettings,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";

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

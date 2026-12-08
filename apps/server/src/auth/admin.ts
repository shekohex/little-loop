/**
 * The administrator's changes to who may come in and where they belong. Each
 * one is recorded, and anything that takes access away ends the sign-ins at
 * once.
 */
import type { AdminUser, AdultStatus } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";
import * as Devices from "../devices/repository.ts";
import { type AllowlistEntry, addEntry, findEntry, normalizeEmail } from "./allowlist.ts";
import { audit } from "./audit.ts";

export type Refused = "invalid-email" | "already-listed" | "managed-by-env" | "own-account";
export type Result<A> = A | Refused | "not-found";

interface Row {
  readonly email: string;
  readonly status: "active" | "suspended";
  readonly is_server_admin: number;
  readonly admin_from_env: number;
  readonly admin_from_dashboard: number;
  readonly household_id: string | null;
  readonly created_at: number;
  readonly last_seen_at: number | null;
  readonly signed_up: number;
  readonly sessions: number;
}

const statusOf = (row: Pick<Row, "status" | "signed_up" | "last_seen_at">): AdultStatus =>
  row.status === "suspended"
    ? "suspended"
    : row.signed_up || row.last_seen_at !== null
      ? "active"
      : "invited";

const toUser = (row: Row): AdminUser => ({
  email: row.email,
  status: statusOf(row),
  isServerAdmin: row.is_server_admin === 1,
  adminSources: [
    ...(row.admin_from_env === 1 ? (["env"] as const) : []),
    ...(row.admin_from_dashboard === 1 ? (["dashboard"] as const) : []),
  ],
  householdId: row.household_id,
  addedAt: row.created_at,
  lastActiveAt: row.last_seen_at,
  sessions: row.sessions,
});

const rows = Effect.fn("admin.rows")(function* (email: string | null) {
  const sql = yield* SqlClient.SqlClient;
  // Better Auth stores `expiresAt` as ISO text, which compares as text.
  return yield* sql<Row>`
    SELECT a.*,
      EXISTS (SELECT 1 FROM "user" u WHERE lower(u.email) = a.email) AS signed_up,
      (SELECT count(*) FROM "session" s JOIN "user" u ON u.id = s.userId
        WHERE lower(u.email) = a.email AND s.expiresAt > ${new Date().toISOString()}) AS sessions
    FROM allowed_email a
    WHERE ${email === null ? sql`1 = 1` : sql`a.email = ${email}`}
    ORDER BY a.created_at DESC, a.email`;
});

export const listUsers = Effect.fn("admin.users")(function* () {
  return (yield* rows(null)).map(toUser);
});

const findUser = Effect.fn("admin.user")(function* (email: string) {
  const [row] = yield* rows(normalizeEmail(email));
  return row ? toUser(row) : ("not-found" as const);
});

const isEmail = (email: string) =>
  email.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email);

const householdExists = Effect.fn("admin.householdExists")(function* (id: string) {
  const sql = yield* SqlClient.SqlClient;
  const found = yield* sql`SELECT 1 FROM household WHERE id = ${id}`;
  return found.length > 0;
});

export const addUser = Effect.fn("admin.addUser")(function* (
  actor: string,
  input: string,
  householdId: string | null,
) {
  const sql = yield* SqlClient.SqlClient;
  const email = normalizeEmail(input);
  if (!isEmail(email)) return "invalid-email" as const;
  if (yield* findEntry(email)) return "already-listed" as const;
  if (householdId !== null && !(yield* householdExists(householdId))) return "not-found" as const;
  yield* addEntry(email);
  yield* sql`UPDATE allowed_email SET household_id = ${householdId} WHERE email = ${email}`;
  yield* audit(actor, "approve_email", email, householdId);
  return yield* findUser(email);
});

/** Every sign-in of theirs, and the child mode of their own devices with it. */
export const endSessions = Effect.fn("admin.endSessions")(function* (email: string) {
  const sql = yield* SqlClient.SqlClient;
  const ended = yield* sql`
    DELETE FROM "session"
    WHERE userId IN (SELECT id FROM "user" WHERE lower(email) = ${email})
    RETURNING id`;
  yield* sql`
    DELETE FROM app_handoff
    WHERE user_id IN (SELECT id FROM "user" WHERE lower(email) = ${email})`;
  yield* sql`DELETE FROM pairing_code WHERE created_by = ${email}`;
  yield* Devices.dropOrphans();
  return ended.length;
});

/**
 * Looks the target up and applies the two rules that protect the way in: the
 * operator's list is changed only in the environment, and nobody removes their
 * own access.
 */
const guarded = <A, E, R>(
  actor: string,
  input: string,
  blocks: (entry: AllowlistEntry) => boolean,
  change: (email: string, entry: AllowlistEntry) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const email = normalizeEmail(input);
    const entry = yield* findEntry(email);
    if (!entry) return "not-found" as const;
    if (blocks(entry)) return "managed-by-env" as const;
    if (email === normalizeEmail(actor)) return "own-account" as const;
    return yield* change(email, entry);
  });

const fromEnv = (entry: AllowlistEntry) => entry.adminSources.includes("env");

export const suspend = (actor: string, input: string) =>
  guarded(actor, input, fromEnv, (email) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE allowed_email SET status = 'suspended' WHERE email = ${email}`;
      const ended = yield* endSessions(email);
      yield* audit(actor, "suspend", email, `sessions ended: ${ended}`);
      return yield* findUser(email);
    }),
  );

export const reactivate = Effect.fn("admin.reactivate")(function* (actor: string, input: string) {
  const sql = yield* SqlClient.SqlClient;
  const email = normalizeEmail(input);
  if (!(yield* findEntry(email))) return "not-found" as const;
  yield* sql`UPDATE allowed_email SET status = 'active' WHERE email = ${email}`;
  yield* audit(actor, "reactivate", email);
  return yield* findUser(email);
});

export const signOutEverywhere = (actor: string, input: string) =>
  guarded(
    actor,
    input,
    () => false,
    (email) =>
      Effect.gen(function* () {
        const ended = yield* endSessions(email);
        yield* audit(actor, "sign_out", email, `sessions ended: ${ended}`);
        return yield* findUser(email);
      }),
  );

/** Forgets the account too, so approving the address again starts afresh. */
export const removeUser = (actor: string, input: string) =>
  guarded(actor, input, fromEnv, (email, entry) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* endSessions(email);
      yield* sql`
        DELETE FROM account WHERE userId IN (SELECT id FROM "user" WHERE lower(email) = ${email})`;
      yield* sql`DELETE FROM "user" WHERE lower(email) = ${email}`;
      yield* sql`DELETE FROM allowed_email WHERE email = ${email}`;
      yield* audit(actor, "remove_email", email, entry.householdId);
      return "removed" as const;
    }),
  );

export const setAdmin = (actor: string, input: string, admin: boolean) =>
  guarded(actor, input, fromEnv, (email) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        UPDATE allowed_email
        SET admin_from_dashboard = ${admin ? 1 : 0},
          is_server_admin = ${admin ? 1 : 0}
        WHERE email = ${email}`;
      yield* audit(actor, admin ? "grant_admin" : "revoke_admin", email);
      return yield* findUser(email);
    }),
  );

/** To an existing household, or to none. Their own devices follow at once. */
export const assignHousehold = Effect.fn("admin.assignHousehold")(function* (
  actor: string,
  input: string,
  householdId: string | null,
) {
  const sql = yield* SqlClient.SqlClient;
  const email = normalizeEmail(input);
  const entry = yield* findEntry(email);
  if (!entry) return "not-found" as const;
  if (householdId !== null && !(yield* householdExists(householdId))) return "not-found" as const;
  if (entry.householdId !== householdId) {
    yield* sql`UPDATE allowed_email SET household_id = ${householdId} WHERE email = ${email}`;
    yield* sql`DELETE FROM pairing_code WHERE created_by = ${email}`;
    yield* Devices.dropOrphans();
    yield* audit(actor, "assign_household", email, householdId);
  }
  return yield* findUser(email);
});

export interface HouseholdRecord {
  readonly id: string;
  readonly name: string | null;
  readonly createdAt: number;
  readonly parents: ReadonlyArray<{ readonly email: string; readonly status: AdultStatus }>;
  readonly devices: number;
}

export const listHouseholds = Effect.fn("admin.households")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const households = yield* sql<{
    id: string;
    name: string | null;
    created_at: number;
    devices: number;
  }>`
    SELECT h.*, (SELECT count(*) FROM device d WHERE d.household_id = h.id) AS devices
    FROM household h ORDER BY h.created_at, h.id`;
  const members = (yield* rows(null)).filter((row) => row.household_id !== null);
  return households.map(
    (household): HouseholdRecord => ({
      id: household.id,
      name: household.name,
      createdAt: household.created_at,
      devices: household.devices,
      parents: members
        .filter((row) => row.household_id === household.id)
        .map((row) => ({ email: row.email, status: statusOf(row) })),
    }),
  );
});

/** An empty household, so parents can be assigned to it before they sign in. */
export const addHousehold = Effect.fn("admin.addHousehold")(function* (
  actor: string,
  name: string,
) {
  const sql = yield* SqlClient.SqlClient;
  const id = crypto.randomUUID();
  yield* sql`
    INSERT INTO household (id, name, created_at) VALUES (${id}, ${name || null}, ${Date.now()})`;
  yield* audit(actor, "add_household", id, name || null);
  return id;
});

export const renameHousehold = Effect.fn("admin.renameHousehold")(function* (
  actor: string,
  id: string,
  name: string,
) {
  const sql = yield* SqlClient.SqlClient;
  if (!(yield* householdExists(id))) return false;
  yield* sql`UPDATE household SET name = ${name || null} WHERE id = ${id}`;
  yield* audit(actor, "rename_household", id, name || null);
  return true;
});

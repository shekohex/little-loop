import type { AdminSource } from "@littleloop/shared";
import type { Locale } from "@littleloop/shared/locale";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { audit } from "./audit.ts";

export interface AllowlistEntry {
  readonly email: string;
  readonly isServerAdmin: boolean;
  readonly adminSources: ReadonlyArray<AdminSource>;
  readonly householdId: string | null;
  readonly status: "active" | "suspended";
}

export class AccessDenied extends Schema.TaggedError<AccessDenied>()("AccessDenied", {
  reason: Schema.Literals(["unverified_email", "not_listed", "suspended"]),
}) {}

/** Exact address matching, ignoring case and surrounding space only. */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** The whole sign-in policy: a verified Google email that is listed and active. */
export const evaluateAccess = (
  entry: AllowlistEntry | undefined,
  emailVerified: boolean,
): Effect.Effect<AllowlistEntry, AccessDenied> => {
  if (!emailVerified) return Effect.fail(new AccessDenied({ reason: "unverified_email" }));
  if (entry === undefined) return Effect.fail(new AccessDenied({ reason: "not_listed" }));
  if (entry.status !== "active") return Effect.fail(new AccessDenied({ reason: "suspended" }));
  return Effect.succeed(entry);
};

interface Row {
  readonly email: string;
  readonly is_server_admin: number;
  readonly admin_from_env: number;
  readonly admin_from_dashboard: number;
  readonly household_id: string | null;
  readonly status: "active" | "suspended";
}

const toEntry = (row: Row): AllowlistEntry => ({
  email: row.email,
  isServerAdmin: row.is_server_admin === 1,
  adminSources: [
    ...(row.admin_from_env === 1 ? (["env"] satisfies AdminSource[]) : []),
    ...(row.admin_from_dashboard === 1 ? (["dashboard"] satisfies AdminSource[]) : []),
  ],
  householdId: row.household_id,
  status: row.status,
});

export const findEntry = Effect.fn("allowlist.findEntry")(function* (email: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<Row>`
    SELECT * FROM allowed_email WHERE email = ${normalizeEmail(email)}`;
  return row === undefined ? undefined : toEntry(row);
});

/** "Last active" is not written more often than this. */
const seenEveryMs = 5 * 60_000;

export const markSeen = Effect.fn("allowlist.markSeen")(function* (email: string) {
  const sql = yield* SqlClient.SqlClient;
  const now = Date.now();
  yield* sql`
    UPDATE allowed_email SET last_seen_at = ${now}
    WHERE email = ${normalizeEmail(email)}
      AND (last_seen_at IS NULL OR last_seen_at < ${now - seenEveryMs})`;
});

/**
 * Lists an email as an active adult, without any role. An address that is
 * already listed is left exactly as it is.
 */
export const addEntry = Effect.fn("allowlist.addEntry")(function* (email: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    INSERT INTO allowed_email (email, status, created_at)
    VALUES (${normalizeEmail(email)}, 'active', ${Date.now()})
    ON CONFLICT (email) DO NOTHING`;
});

/** The adult's chosen UI language, kept with their account. */
export const readLocale = Effect.fn("allowlist.readLocale")(function* (email: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ ui_locale: Locale | null }>`
    SELECT ui_locale FROM allowed_email WHERE email = ${normalizeEmail(email)}`;
  return row?.ui_locale ?? null;
});

export const saveLocale = Effect.fn("allowlist.saveLocale")(function* (
  email: string,
  locale: Locale,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    UPDATE allowed_email SET ui_locale = ${locale} WHERE email = ${normalizeEmail(email)}`;
});

/** `ADMIN_EMAILS`: comma separated. */
export const parseEmailList = (value: string) => [
  ...new Set(value.split(",").map(normalizeEmail).filter(Boolean)),
];

const envActor = "ADMIN_EMAILS";

/**
 * Makes the environment's admin list true. Everyone on it is listed, active and
 * a server admin. Anyone who left it loses the admin role it gave them, keeps a
 * role granted separately, and stays an approved adult.
 */
export const syncEnvAdmins = Effect.fn("allowlist.syncEnvAdmins")(function* (
  emails: ReadonlyArray<string>,
) {
  const sql = yield* SqlClient.SqlClient;

  for (const email of emails) {
    const before = yield* findEntry(email);
    const granted = before?.adminSources.includes("env") === true;
    if (granted && before?.status === "active") continue;
    yield* addEntry(email);
    yield* sql`
      UPDATE allowed_email SET is_server_admin = 1, admin_from_env = 1, status = 'active'
      WHERE email = ${email}`;
    if (!granted) yield* audit(envActor, "grant_admin", email);
    if (before?.status === "suspended") yield* audit(envActor, "reactivate", email);
  }

  const fromEnv = yield* sql<{ email: string }>`
    SELECT email FROM allowed_email WHERE admin_from_env = 1`;
  for (const { email } of fromEnv) {
    if (emails.includes(email)) continue;
    yield* sql`
      UPDATE allowed_email SET admin_from_env = 0, is_server_admin = admin_from_dashboard
      WHERE email = ${email}`;
    yield* audit(envActor, "revoke_admin", email);
  }
});

/**
 * The household of a listed adult, creating one if they have none. Safe to
 * repeat: the conditional update lets only one new household win.
 */
export const ensureOwnHousehold = Effect.fn("allowlist.ensureOwnHousehold")(function* (
  email: string,
) {
  const sql = yield* SqlClient.SqlClient;
  const id = crypto.randomUUID();
  yield* sql`
    UPDATE allowed_email SET household_id = ${id}
    WHERE email = ${normalizeEmail(email)} AND household_id IS NULL`;
  const entry = yield* findEntry(email);
  const householdId = entry?.householdId;
  if (!householdId) return yield* Effect.die(new Error("Household for an unlisted email"));
  yield* sql`
    INSERT INTO household (id, created_at) VALUES (${householdId}, ${Date.now()})
    ON CONFLICT (id) DO NOTHING`;
  return householdId;
});

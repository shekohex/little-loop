import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";

export interface AllowlistEntry {
  readonly email: string;
  readonly isServerAdmin: boolean;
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
  readonly household_id: string | null;
  readonly status: "active" | "suspended";
}

export const findEntry = Effect.fn("allowlist.findEntry")(function* (email: string) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<Row>`
    SELECT email, is_server_admin, household_id, status
    FROM allowed_email WHERE email = ${normalizeEmail(email)}`;
  const row = rows[0];
  return row === undefined
    ? undefined
    : ({
        email: row.email,
        isServerAdmin: row.is_server_admin === 1,
        householdId: row.household_id,
        status: row.status,
      } satisfies AllowlistEntry);
});

export const putEntry = Effect.fn("allowlist.putEntry")(function* (entry: AllowlistEntry) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    INSERT INTO allowed_email (email, is_server_admin, household_id, status, created_at)
    VALUES (${normalizeEmail(entry.email)}, ${entry.isServerAdmin ? 1 : 0},
            ${entry.householdId}, ${entry.status}, ${Date.now()})
    ON CONFLICT (email) DO UPDATE SET
      is_server_admin = excluded.is_server_admin,
      household_id = excluded.household_id,
      status = excluded.status`;
});

/** The household created for the operator on first install. */
export const initialHouseholdId = "home";

/**
 * Pre-authorizes the first operator. Does nothing once any server admin exists,
 * so changing `INITIAL_ADMIN_EMAIL` later never grants admin rights.
 */
export const seedInitialAdmin = Effect.fn("allowlist.seedInitialAdmin")(function* (email: string) {
  const sql = yield* SqlClient.SqlClient;
  const admins = yield* sql`SELECT 1 FROM allowed_email WHERE is_server_admin = 1 LIMIT 1`;
  if (admins.length > 0) return;
  yield* putEntry({
    email,
    isServerAdmin: true,
    householdId: initialHouseholdId,
    status: "active",
  });
});

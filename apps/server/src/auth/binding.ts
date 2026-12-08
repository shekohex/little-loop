/**
 * An approved email belongs to one Google account: the issuer and subject of
 * the first one that signs in with it. An address that turns up on another
 * account, reassigned or recreated, is refused. An account whose address
 * changes has to be approved again under the new one.
 */
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";
import * as Devices from "../devices/repository.ts";
import { endSessions } from "./admin.ts";
import { findEntry, normalizeEmail } from "./allowlist.ts";
import { audit, auditHourly } from "./audit.ts";

/** The verified claims of a Google ID token that decide whose approval this is. */
export interface GoogleIdentity {
  readonly iss: string;
  readonly sub: string;
  readonly email: string;
  readonly emailVerified: boolean;
}

/** `null` unless Google's claims name an account and an address. */
export const googleIdentity = (
  claims: Readonly<Record<string, unknown>>,
): GoogleIdentity | null => {
  const { iss, sub, email, email_verified } = claims;
  if (typeof iss !== "string" || typeof sub !== "string" || typeof email !== "string") return null;
  return {
    // Google writes its own name both ways.
    iss: iss === "accounts.google.com" ? "https://accounts.google.com" : iss,
    sub,
    email: normalizeEmail(email),
    emailVerified: email_verified === true || email_verified === "true",
  };
};

const actor = "sign-in";

interface Binding {
  readonly google_iss: string | null;
  readonly google_sub: string | null;
}

const bindingOf = Effect.fn("binding.read")(function* (email: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<Binding>`
    SELECT google_iss, google_sub FROM allowed_email WHERE email = ${email}`;
  return row;
});

const matches = (binding: Binding, identity: GoogleIdentity) =>
  binding.google_sub === identity.sub && binding.google_iss === identity.iss;

/**
 * Runs as soon as Google says who is signing in, before Better Auth looks the
 * account up. If this account was bound to another address, that approval ends
 * here; once the new address is approved too, the account moves to it.
 */
export const noticeEmailChange = Effect.fn("binding.emailChange")(function* (
  identity: GoogleIdentity,
) {
  const sql = yield* SqlClient.SqlClient;
  if (!identity.emailVerified) return;
  const [previous] = yield* sql<{ email: string }>`
    SELECT email FROM allowed_email
    WHERE google_sub = ${identity.sub} AND google_iss = ${identity.iss}
      AND email <> ${identity.email}`;
  if (!previous) return;
  yield* endSessions(previous.email);

  const next = yield* findEntry(identity.email);
  const binding = yield* bindingOf(identity.email);
  const approved =
    next?.status === "active" &&
    binding !== undefined &&
    (binding.google_sub === null || matches(binding, identity));
  if (!approved) {
    yield* auditHourly(actor, "email_changed", previous.email, identity.email);
    return;
  }

  yield* sql`
    DELETE FROM account
    WHERE userId IN (SELECT id FROM "user" WHERE lower(email) = ${previous.email})`;
  yield* sql`DELETE FROM "user" WHERE lower(email) = ${previous.email}`;
  // The old address stays closed to everyone until an administrator removes it
  // and approves it again.
  yield* sql`
    UPDATE allowed_email SET google_sub = ${`moved:${identity.sub}`}
    WHERE email = ${previous.email}`;
  yield* Devices.dropOrphans();
  yield* audit(actor, "email_changed", previous.email, identity.email);
});

/**
 * Whether this Google account may use the approval its email has, binding the
 * two if neither is spoken for.
 */
export const claimApproval = Effect.fn("binding.claim")(function* (identity: GoogleIdentity) {
  const sql = yield* SqlClient.SqlClient;
  const entry = yield* findEntry(identity.email);
  if (!identity.emailVerified || entry?.status !== "active") return false;

  const [elsewhere] = yield* sql`
    SELECT 1 FROM allowed_email
    WHERE google_sub = ${identity.sub} AND google_iss = ${identity.iss}
      AND email <> ${identity.email}`;
  if (elsewhere) return false;

  yield* sql`
    UPDATE allowed_email SET google_iss = ${identity.iss}, google_sub = ${identity.sub}
    WHERE email = ${identity.email} AND google_sub IS NULL`;
  const binding = yield* bindingOf(identity.email);
  if (binding && matches(binding, identity)) return true;
  yield* auditHourly(actor, "refused_other_account", identity.email);
  return false;
});

/**
 * Whether this signed-in user is the Google account their email is bound to.
 * Asked on every request, like the allowlist itself.
 */
export const holdsApproval = Effect.fn("binding.holds")(function* (userId: string, email: string) {
  const sql = yield* SqlClient.SqlClient;
  const binding = yield* bindingOf(normalizeEmail(email));
  // Unbound only until the first Google sign-in with this address.
  if (!binding?.google_sub) return binding !== undefined;
  const [account] = yield* sql`
    SELECT 1 FROM account
    WHERE userId = ${userId} AND providerId = 'google' AND accountId = ${binding.google_sub}`;
  return account !== undefined;
});

/** For the log after a deploy: how many approvals are tied to an account. */
export const bindingCounts = Effect.fn("binding.counts")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ bound: number; unbound: number; without: number }>`
    SELECT count(google_sub) AS bound, count(*) - count(google_sub) AS unbound,
      (SELECT count(*) FROM "user" u
        WHERE EXISTS (SELECT 1 FROM account a WHERE a.userId = u.id AND a.providerId = 'google')
          AND NOT EXISTS (
            SELECT 1 FROM allowed_email e JOIN account a ON a.accountId = e.google_sub
            WHERE a.userId = u.id AND e.email = lower(u.email))) AS without
    FROM allowed_email`;
  return row;
});

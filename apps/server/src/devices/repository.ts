/**
 * Child device credentials and pairing codes. They live beside the adult
 * sessions because a device that is pairing does not yet know its household.
 */
import type { Device, DeviceSession, NewDevice } from "@littleloop/shared";
import {
  type DevicePlatform,
  deviceTokenPrefix,
  pairingCodeDigits,
  pairingCodeSeconds,
} from "@littleloop/shared/devices";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";

/**
 * Wrong codes allowed in the window, from one network and from everywhere. A
 * code is one in 100 million and lives five minutes, so the shared ceiling can
 * be high: reaching it, which blocks everyone's pairing for a while, then takes
 * a hundred networks working together.
 */
const triesPerSource = 10;
const triesInAll = 1000;
const attemptWindowMs = 10 * 60_000;
/** "Last seen" is not written more often than this. */
const seenEveryMs = 60_000;

interface Row {
  readonly id: string;
  readonly household_id: string;
  readonly name: string;
  readonly platform: DevicePlatform;
  readonly kind: "paired" | "own";
  readonly session_id: string | null;
  readonly created_at: number;
  readonly last_seen_at: number;
}

const sha256 = (value: string) =>
  Effect.promise(async () => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(
      "",
    );
  });

const newToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const text = btoa(String.fromCharCode(...bytes));
  return deviceTokenPrefix + text.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
};

/** Evenly distributed digits: values past the last whole range are redrawn. */
const newCode = () => {
  const range = 10 ** pairingCodeDigits;
  const limit = Math.floor(2 ** 32 / range) * range;
  const buffer = new Uint32Array(1);
  let value = limit;
  while (value >= limit) value = crypto.getRandomValues(buffer)[0] ?? limit;
  return String(value % range).padStart(pairingCodeDigits, "0");
};

const toSession = (row: Row): DeviceSession => ({
  deviceId: row.id,
  householdId: row.household_id,
  name: row.name,
  kind: row.kind,
  pairedSecondsAgo: Math.max(0, Math.round((Date.now() - row.created_at) / 1000)),
});

/**
 * What keeps a credential good. A child's device lasts while its household has
 * an active adult. A parent's own device is only as good as the sign-in that
 * made it: signing out, expiry, suspension or leaving the household ends it.
 * Better Auth stores `expiresAt` as ISO text, which compares as text.
 */
const stillOpens = (sql: SqlClient.SqlClient) => sql`
  (device.kind = 'paired' and exists (
    select 1 from allowed_email a
    where a.household_id = device.household_id and a.status = 'active'))
  or (device.kind = 'own' and exists (
    select 1 from "session" s
    join "user" u on u.id = s.userId
    join allowed_email a on a.email = lower(u.email)
    where s.id = device.session_id and s.expiresAt > ${new Date().toISOString()}
      and a.status = 'active' and a.household_id = device.household_id))`;

/**
 * Removes own devices whose sign-in is gone. Only where devices are listed or
 * made, or access is taken away: looking one up, which every media range
 * request does, writes nothing.
 */
export const dropOrphans = Effect.fn("devices.dropOrphans")(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`delete from device where kind = 'own' and not (${stillOpens(sql)})`;
});

const issue = Effect.fn("devices.issue")(function* (
  householdId: string,
  device: Pick<NewDevice, "name" | "platform">,
  kind: Row["kind"],
  sessionId: string | null,
) {
  const sql = yield* SqlClient.SqlClient;
  const token = newToken();
  const now = Date.now();
  const row: Row = {
    id: crypto.randomUUID(),
    household_id: householdId,
    name: device.name,
    platform: device.platform,
    kind,
    session_id: sessionId,
    created_at: now,
    last_seen_at: now,
  };
  yield* sql`
    insert into device (id, household_id, name, platform, kind, token_hash, session_id,
      created_at, last_seen_at)
    values (${row.id}, ${householdId}, ${row.name}, ${row.platform}, ${kind},
      ${yield* sha256(token)}, ${sessionId}, ${now}, ${now})`;
  return { session: toSession(row), token };
});

export const createPairingCode = Effect.fn("devices.createPairingCode")(function* (
  householdId: string,
  createdBy: string,
) {
  const sql = yield* SqlClient.SqlClient;
  const now = Date.now();
  yield* sql`
    delete from pairing_code where household_id = ${householdId} or expires_at <= ${now}`;
  const code = newCode();
  yield* sql`
    insert into pairing_code (code_hash, household_id, created_by, expires_at)
    values (${yield* sha256(code)}, ${householdId}, ${createdBy},
      ${now + pairingCodeSeconds * 1000})`;
  return { code, expiresInSeconds: pairingCodeSeconds };
});

export const claimPairingCode = Effect.fn("devices.claimPairingCode")(function* (
  code: string,
  device: Pick<NewDevice, "name" | "platform">,
  source: string,
) {
  const sql = yield* SqlClient.SqlClient;
  const now = Date.now();
  yield* sql`delete from pairing_attempt where at <= ${now - attemptWindowMs}`;
  const [tries] = yield* sql<{ here: number; total: number }>`
    select coalesce(sum(source = ${source}), 0) as here, count(*) as total from pairing_attempt`;
  if (tries && (tries.here >= triesPerSource || tries.total >= triesInAll)) {
    return "limited" as const;
  }
  // Taking the code and checking it are one statement, so it works only once.
  // Whoever made it must still be an active member of that household.
  const [taken] = yield* sql<{ household_id: string }>`
    delete from pairing_code where code_hash = ${yield* sha256(code)} and expires_at > ${now}
      and exists (
        select 1 from allowed_email a
        where a.email = pairing_code.created_by and a.status = 'active'
          and a.household_id = pairing_code.household_id)
    returning household_id`;
  if (!taken) {
    yield* sql`insert into pairing_attempt (source, at) values (${source}, ${now})`;
    return "rejected" as const;
  }
  return yield* issue(taken.household_id, device, "paired", null);
});

/** One per sign-in: asking again replaces the earlier one. */
export const createOwnDevice = Effect.fn("devices.createOwnDevice")(function* (
  householdId: string,
  sessionId: string,
  device: Pick<NewDevice, "name" | "platform">,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* dropOrphans();
  yield* sql`delete from device where kind = 'own' and session_id = ${sessionId}`;
  return yield* issue(householdId, device, "own", sessionId);
});

/** Who this credential is, or `null` if it opens nothing any more. */
export const findDevice = Effect.fn("devices.find")(function* (token: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<Row>`
    select * from device where token_hash = ${yield* sha256(token)} and (${stillOpens(sql)})`;
  if (!row) return null;
  const now = Date.now();
  if (now - row.last_seen_at > seenEveryMs) {
    yield* sql`update device set last_seen_at = ${now} where id = ${row.id}`;
  }
  return toSession(row);
});

export const forgetDevice = Effect.fn("devices.forget")(function* (token: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`delete from device where token_hash = ${yield* sha256(token)}`;
});

export const listDevices = Effect.fn("devices.list")(function* (
  householdId: string,
  currentSessionId: string | null,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* dropOrphans();
  const rows = yield* sql<Row>`
    select * from device where household_id = ${householdId} order by created_at, id`;
  return rows.map(
    (row): Device => ({
      id: row.id,
      name: row.name,
      platform: row.platform,
      kind: row.kind,
      current: row.session_id !== null && row.session_id === currentSessionId,
      pairedAt: row.created_at,
      lastSeenAt: row.last_seen_at,
    }),
  );
});

export const renameDevice = Effect.fn("devices.rename")(function* (
  householdId: string,
  deviceId: string,
  name: string,
) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`
    update device set name = ${name} where id = ${deviceId} and household_id = ${householdId}
    returning id`;
  return rows.length > 0;
});

/**
 * For a parent's own device the sign-in goes too; otherwise it would simply ask
 * for a new credential.
 */
export const revokeDevice = Effect.fn("devices.revoke")(function* (
  householdId: string,
  deviceId: string,
) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<Row>`
    delete from device where id = ${deviceId} and household_id = ${householdId} returning *`;
  if (!row) return false;
  if (row.session_id !== null) yield* sql`delete from "session" where id = ${row.session_id}`;
  return true;
});

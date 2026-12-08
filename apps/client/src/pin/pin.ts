/**
 * The parent PIN: a gate on this device between child mode and parent screens.
 * It is not sign-in, never reaches the server, and only a salted, slow hash of
 * it is kept.
 */
import { deviceStore } from "../device/store";
import { derive, iterations, randomSalt } from "./derive";

export const pinLength = 6;

const freeAttempts = 5;
const firstLockMs = 30_000;
const longestLockMs = 15 * 60_000;

interface PinRecord {
  readonly salt: string;
  readonly hash: string;
  readonly iterations: number;
  readonly failures: number;
  readonly lockedUntil: number;
}

/** `owner` is an adult's user id, or the paired device itself (see `owner.ts`). */
const key = (owner: string) => `littleloop.pin.${owner}`;

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const fromHex = (hex: string) =>
  Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));

const readRecord = async (owner: string) => {
  const value = await deviceStore.get(key(owner));
  return value === null ? null : (JSON.parse(value) as PinRecord);
};

const writeRecord = (owner: string, record: PinRecord) =>
  deviceStore.set(key(owner), JSON.stringify(record));

export const hasPin = async (owner: string) => (await readRecord(owner)) !== null;

export const clearPin = (owner: string) => deviceStore.remove(key(owner));

export const setPin = async (owner: string, pin: string) => {
  const salt = randomSalt();
  await writeRecord(owner, {
    salt: toHex(salt),
    hash: toHex(await derive(pin, salt, iterations)),
    iterations,
    failures: 0,
    lockedUntil: 0,
  });
};

/** When the next try is allowed, in epoch milliseconds; in the past if now. */
export const pinLockedUntil = async (owner: string) => (await readRecord(owner))?.lockedUntil ?? 0;

export type PinCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly lockedUntil: number; readonly attemptsLeft: number };

/**
 * Wrong tries slow down: after five, wait 30 seconds, doubling with each one
 * after that up to 15 minutes. The count survives reloads and restarts.
 */
export const checkPin = async (owner: string, pin: string): Promise<PinCheck> => {
  const record = await readRecord(owner);
  if (!record) return { ok: false, lockedUntil: 0, attemptsLeft: 0 };
  if (Date.now() < record.lockedUntil) {
    return { ok: false, lockedUntil: record.lockedUntil, attemptsLeft: 0 };
  }

  // Counted before checking, so closing the app mid-check does not undo it.
  const failures = record.failures + 1;
  const lockedUntil =
    failures < freeAttempts
      ? 0
      : Date.now() + Math.min(firstLockMs * 2 ** (failures - freeAttempts), longestLockMs);
  await writeRecord(owner, { ...record, failures, lockedUntil });

  const hash = toHex(await derive(pin, fromHex(record.salt), record.iterations));
  if (hash !== record.hash) {
    return { ok: false, lockedUntil, attemptsLeft: Math.max(freeAttempts - failures, 0) };
  }
  await writeRecord(owner, { ...record, failures: 0, lockedUntil: 0 });
  return { ok: true };
};

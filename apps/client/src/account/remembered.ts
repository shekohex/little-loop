/**
 * Who this device was when the server last answered. It is what lets the app
 * open with no connection, and tell a revoked device from a brand new one.
 */
import type { DeviceSession, Household, Member } from "@littleloop/shared";
import { readBackendMode } from "../backend/mode";
import { deviceStore } from "../device/store";

export type Remembered =
  | { readonly status: "member"; readonly member: Member; readonly household: Household | null }
  | { readonly status: "paired"; readonly device: DeviceSession }
  | { readonly status: "revoked" };

/**
 * Each mode remembers its own account, so switching mode never makes the other
 * look like a different household (which would clear its caches and downloads).
 * Self-hosted keeps the key installs already have.
 */
const key = (() => {
  const mode = readBackendMode();
  return mode === "self-hosted" ? "littleloop.account" : `littleloop.account.${mode}`;
})();

export const readRemembered = async () => {
  try {
    const value = await deviceStore.get(key);
    return value === null ? null : (JSON.parse(value) as Remembered);
  } catch {
    return null;
  }
};

export const remember = (account: Remembered) =>
  deviceStore.set(key, JSON.stringify(account)).catch(() => {});

export const forgetRemembered = () => deviceStore.remove(key).catch(() => {});

export const householdOf = (account: Remembered | null) =>
  account?.status === "member"
    ? account.member.householdId
    : account?.status === "paired"
      ? account.device.householdId
      : null;

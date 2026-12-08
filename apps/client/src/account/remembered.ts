/**
 * Who this device was when the server last answered. It is what lets the app
 * open with no connection, and tell a revoked device from a brand new one.
 */
import type { DeviceSession, Household, Member } from "@littleloop/shared";
import { deviceStore } from "../device/store";

export type Remembered =
  | { readonly status: "member"; readonly member: Member; readonly household: Household | null }
  | { readonly status: "paired"; readonly device: DeviceSession }
  | { readonly status: "revoked" };

const key = "littleloop.account";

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

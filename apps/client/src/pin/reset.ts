/**
 * A forgotten or changed PIN needs proof that an adult asked: signing in with
 * Google again, or for a child device a new pairing code. The request is noted
 * first. The old PIN stays until the proof has arrived, the grown-up question
 * is answered and a new PIN is saved over it.
 */
import type { Member } from "@littleloop/shared";
import { deviceStore } from "../device/store";
import { deviceOwner } from "./owner.ts";

const key = "littleloop.pin-reset";
const validForMs = 10 * 60_000;

/** A PIN can only be chosen this soon after signing in with Google. */
export const freshSignInSeconds = 10 * 60;

interface Request {
  readonly owner: string;
  /** The sign-in that asked; the proof is a newer one. */
  readonly signedInAt: number;
  readonly expiresAt: number;
}

const note = (owner: string, signedInAt: number) =>
  deviceStore.set(
    key,
    JSON.stringify({ owner, signedInAt, expiresAt: Date.now() + validForMs } satisfies Request),
  );

export const requestPinReset = (member: Member) => note(member.userId, member.signedInAt);

/** A new pairing code was just used, which is the proof for a child device. */
export const allowDevicePinReset = () => note(deviceOwner, 0);

export const cancelPinReset = () => deviceStore.remove(key);

/** Whether `owner` has proved themselves since asking. */
export const pinResetReady = async (owner: string, signedInAt: number) => {
  const value = await deviceStore.get(key);
  if (value === null) return false;
  const pending = JSON.parse(value) as Request;
  if (Date.now() > pending.expiresAt) {
    await cancelPinReset();
    return false;
  }
  return pending.owner === owner && signedInAt > pending.signedInAt;
};

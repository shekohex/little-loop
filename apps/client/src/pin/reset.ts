/**
 * Forgetting the PIN is solved by signing in with Google again. The request is
 * noted before leaving, and the old PIN is dropped only once the same adult
 * comes back with a newer sign-in.
 */
import type { Member } from "@littleloop/shared";
import { deviceStore } from "../device/store";
import { clearPin } from "./pin.ts";

const key = "littleloop.pin-reset";
const validForMs = 10 * 60_000;

/** A PIN can only be chosen this soon after signing in with Google. */
export const freshSignInSeconds = 10 * 60;

interface Request {
  readonly userId: string;
  readonly signedInAt: number;
  readonly expiresAt: number;
}

export const requestPinReset = (member: Member) =>
  deviceStore.set(
    key,
    JSON.stringify({
      userId: member.userId,
      signedInAt: member.signedInAt,
      expiresAt: Date.now() + validForMs,
    } satisfies Request),
  );

export const cancelPinReset = () => deviceStore.remove(key);

export const finishPinReset = async (member: Member) => {
  const value = await deviceStore.get(key);
  if (value === null) return;
  const pending = JSON.parse(value) as Request;
  if (Date.now() > pending.expiresAt) return cancelPinReset();
  if (pending.userId !== member.userId || member.signedInAt <= pending.signedInAt) return;
  await clearPin(member.userId);
  await cancelPinReset();
};

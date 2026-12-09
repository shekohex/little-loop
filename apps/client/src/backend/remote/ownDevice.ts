/**
 * A parent's own device shows child mode with a device credential too, never
 * with the parent's session. It asks for one the first time, and again after a
 * new sign-in, because the credential lasts only as long as that sign-in.
 */
import type { Member } from "@littleloop/shared";
import { defaultDeviceName } from "../../device/name.ts";
import { devicePlatform } from "../../device/platform";
import { deviceStore } from "../../device/store";
import { api } from "./api.ts";
import { credentialDelivery, keepDeviceToken } from "./credential";

export const ownDeviceKey = "littleloop.own-device";

const get = async (householdId: string, signedInAt: number) => {
  const current = await api.deviceSession();
  const made = await deviceStore.get(ownDeviceKey);
  if (
    current?.kind === "own" &&
    current.householdId === householdId &&
    made === `${current.deviceId} ${signedInAt}`
  ) {
    return;
  }
  if (current) await api.forgetDevice();
  const platform = devicePlatform();
  const issued = await api.createOwnDevice(householdId, {
    name: defaultDeviceName[platform],
    platform,
    credential: credentialDelivery,
  });
  await keepDeviceToken(issued.token);
  await deviceStore.set(ownDeviceKey, `${issued.session.deviceId} ${signedInAt}`);
};

/** Two screens asking at once must not each replace the other's credential. */
let asking: Promise<void> | null = null;

export const ensureOwnDevice = (member: Pick<Member, "householdId" | "signedInAt">) => {
  const { householdId, signedInAt } = member;
  if (!householdId) return Promise.resolve();
  asking ??= get(householdId, signedInAt).finally(() => {
    asking = null;
  });
  return asking;
};

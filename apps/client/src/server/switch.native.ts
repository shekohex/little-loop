/**
 * Moving to another server carries nothing over: the session, the device
 * credential, PINs, downloads and caches all go before the new address is
 * stored, and the app starts again.
 */
import * as SecureStore from "expo-secure-store";
import { forgetHouseholdData } from "../account/forget.ts";
import { forgetRemembered, readRemembered } from "../account/remembered.ts";
import type { Backend } from "../backend/types.ts";
import { deviceOwner } from "../pin/owner.ts";
import { clearPin } from "../pin/pin.ts";
import { cancelPinReset } from "../pin/reset.ts";

export const switchServer = async (backend: Backend, origin: string) => {
  await backend.server.release();

  const account = await readRemembered();
  if (account?.status === "member") await clearPin(account.member.userId);
  await clearPin(deviceOwner);
  await cancelPinReset();
  await SecureStore.deleteItemAsync("littleloop.mode");
  await forgetRemembered();
  await forgetHouseholdData(backend);

  await backend.server.use(origin);
};

/**
 * Moving to another server carries nothing over: the session, the device
 * credential, PINs, downloads and caches all go before the new address is
 * stored, and the app starts again.
 */
import { storageAdapter } from "@better-auth/expo/client";
import { reloadAppAsync } from "expo";
import * as SecureStore from "expo-secure-store";
import { forgetHouseholdData } from "../account/forget.ts";
import { forgetRemembered, readRemembered } from "../account/remembered.ts";
import { api } from "../api";
import { authClient } from "../auth/client.native";
import { defaultOrigin, originKey } from "../auth/origin.native";
import { dropDeviceToken } from "../device/credential.native";
import { deviceOwner } from "../pin/owner.ts";
import { clearPin } from "../pin/pin.ts";
import { cancelPinReset } from "../pin/reset.ts";

export const switchServer = async (origin: string) => {
  // Tell the old server, but do not wait on one that is not answering.
  await Promise.race([
    Promise.allSettled([api.forgetDevice(), authClient.signOut()]),
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]);

  const account = await readRemembered();
  if (account?.status === "member") await clearPin(account.member.userId);
  await clearPin(deviceOwner);
  await cancelPinReset();
  await dropDeviceToken();
  const auth = storageAdapter(SecureStore);
  await auth.setItemAsync("littleloop_cookie", "{}");
  await auth.setItemAsync("littleloop_session_data", "{}");
  await SecureStore.deleteItemAsync("littleloop.mode");
  await SecureStore.deleteItemAsync("littleloop.own-device");
  await forgetRemembered();
  await forgetHouseholdData();

  if (origin === defaultOrigin) await SecureStore.deleteItemAsync(originKey);
  else await SecureStore.setItemAsync(originKey, origin);
  await reloadAppAsync("Server changed");
};

/**
 * Android: another server can be chosen. Moving to it carries nothing over: the
 * session and the device credential go before the new address is stored, and
 * the app starts again. The rest (PINs, downloads, caches) is the app's own to
 * forget, in `src/server/switch.native.ts`.
 */
import { storageAdapter } from "@better-auth/expo/client";
import { reloadAppAsync } from "expo";
import * as SecureStore from "expo-secure-store";
import type { ServerApi } from "../types.ts";
import { api } from "./api.ts";
import { authClient } from "./auth/client.native";
import { defaultOrigin, originKey, serverOrigin } from "./auth/origin.native";
import { checkServer } from "./check.ts";
import { dropDeviceToken } from "./credential.native";
import { ownDeviceKey } from "./ownDevice.ts";

export const canChangeServer = true;

export const serverApi: ServerApi = {
  origin: serverOrigin,
  defaultOrigin,
  check: checkServer,
  release: async () => {
    // Tell the old server, but do not wait on one that is not answering.
    await Promise.race([
      Promise.allSettled([api.forgetDevice(), authClient.signOut()]),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
  },
  use: async (origin) => {
    await dropDeviceToken();
    const auth = storageAdapter(SecureStore);
    await auth.setItemAsync("littleloop_cookie", "{}");
    await auth.setItemAsync("littleloop_session_data", "{}");
    await SecureStore.deleteItemAsync(ownDeviceKey);
    if (origin === defaultOrigin) await SecureStore.deleteItemAsync(originKey);
    else await SecureStore.setItemAsync(originKey, origin);
    await reloadAppAsync("Server changed");
  },
};

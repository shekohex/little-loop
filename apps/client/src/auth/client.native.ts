import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { serverOrigin } from "./origin.native";

/**
 * Native: the session lives in the device keystore and Google sign-in returns
 * through the `littleloop://` scheme. Not exercised until the Android build.
 */
export const authClient = createAuthClient({
  baseURL: serverOrigin,
  basePath: "/api/auth",
  plugins: [
    expoClient({ scheme: "littleloop", storagePrefix: "littleloop", storage: SecureStore }),
  ],
});

import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";

const origin = process.env.EXPO_PUBLIC_API_ORIGIN ?? "https://little-loop.0iq.xyz";

/**
 * Native: the session lives in the device keystore and Google sign-in returns
 * through the `littleloop://` scheme. Not exercised until the Android build.
 */
export const authClient = createAuthClient({
  baseURL: origin,
  basePath: "/api/auth",
  plugins: [
    expoClient({ scheme: "littleloop", storagePrefix: "littleloop", storage: SecureStore }),
  ],
});

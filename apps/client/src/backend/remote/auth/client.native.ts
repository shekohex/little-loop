import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { serverOrigin } from "./origin.native";

/**
 * Native: the session lives in the device keystore. Google sign-in does not go
 * through this client but through `google.native.ts`.
 */
export const authClient = createAuthClient({
  // The store build has no address until a grown-up types one; `.invalid` never resolves.
  baseURL: serverOrigin || "https://no-server.invalid",
  basePath: "/api/auth",
  // The auth routes take writes only from their own origin, which a browser
  // would name by itself.
  fetchOptions: { headers: { origin: serverOrigin || "https://no-server.invalid" } },
  plugins: [
    expoClient({ scheme: "littleloop", storagePrefix: "littleloop", storage: SecureStore }),
  ],
});

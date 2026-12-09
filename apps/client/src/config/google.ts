/**
 * The OAuth client the app asks Google's account sheet for a token with
 * (`EXPO_PUBLIC_GOOGLE_APP_CLIENT_ID`, fixed when the app is bundled; public).
 *
 * - Unset: the store build uses the publisher's (`@littleloop/shared/google`),
 *   the full build none.
 * - An ID: that client. `none`: no client of the app's own.
 *
 * Empty here means the app asks with the server's own client, which only works
 * where this build's signing key is registered in that server's Google project.
 */
import { officialGoogleAppClientId } from "@littleloop/shared/google";
import { isStore } from "./flavor.ts";

const configured = (process.env.EXPO_PUBLIC_GOOGLE_APP_CLIENT_ID ?? "").trim();

export const googleAppClientId =
  configured === "none" ? "" : configured || (isStore ? officialGoogleAppClientId : "");

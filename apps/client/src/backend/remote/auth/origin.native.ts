import * as SecureStore from "expo-secure-store";
import { isStore } from "../../../config/flavor.ts";

/**
 * The server this build ships with. The store build ships with none: a grown-up
 * types their own HTTPS address before anything is sent (`ServerAddressGate`), and
 * until then the origin is empty and no request leaves the phone.
 */
export const defaultOrigin = isStore
  ? ""
  : (process.env.EXPO_PUBLIC_API_ORIGIN ?? "https://little-loop.0iq.xyz");

export const originKey = "littleloop.origin";

const stored = () => {
  try {
    return SecureStore.getItem(originKey);
  } catch {
    return null;
  }
};

/**
 * The server this install talks to. Read once, before anything else is set up,
 * so switching servers reloads the app.
 */
export const serverOrigin = stored() ?? defaultOrigin;

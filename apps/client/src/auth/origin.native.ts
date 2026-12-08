import * as SecureStore from "expo-secure-store";

/** The server this build ships with. */
export const defaultOrigin = process.env.EXPO_PUBLIC_API_ORIGIN ?? "https://little-loop.0iq.xyz";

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

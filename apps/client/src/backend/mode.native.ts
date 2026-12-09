/** Android: the mode is kept in the keystore, next to the server address. */
import * as SecureStore from "expo-secure-store";
import { type BackendMode, backendModes } from "./types.ts";

const key = "littleloop.backend-mode";

/** What is stored, or `self-hosted`: the only mode there is today. */
export const readBackendMode = (): BackendMode => {
  try {
    const stored = SecureStore.getItem(key);
    return backendModes.find((mode) => mode === stored) ?? "self-hosted";
  } catch {
    return "self-hosted";
  }
};

/** Takes effect when the app starts again. */
export const chooseBackendMode = async (mode: BackendMode) => {
  if (mode === "self-hosted") await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, mode);
};

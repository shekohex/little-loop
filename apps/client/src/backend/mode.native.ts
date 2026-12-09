/** Android: the mode is kept in the keystore, next to the server address. */
import { reloadAppAsync } from "expo";
import * as SecureStore from "expo-secure-store";
import { type BackendMode, backendModes } from "./types.ts";

const key = "littleloop.backend-mode";

/** The grown-up's first choice can be to keep everything on this device. */
export const canKeepOnDevice = true;

/** What is stored, or `self-hosted`: what an install is before it chooses. */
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

/** Stores the choice and starts the app again, so nothing runs on the old one. */
export const keepOnDevice = async () => {
  await chooseBackendMode("local");
  await reloadAppAsync("Keeping everything on this device");
};

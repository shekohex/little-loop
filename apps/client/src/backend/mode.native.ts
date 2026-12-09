/** Android: the mode is kept in the keystore, next to the server address. */
import { reloadAppAsync } from "expo";
import * as SecureStore from "expo-secure-store";
import { entitlement } from "../entitlement/entitlement.ts";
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

/**
 * Whether this install has been told what it is. Until then nothing may reach
 * a server: the first screen asks, and only the answer decides who is called.
 * Installs from before the question have no stored mode; the account check
 * treats a remembered account as an answer.
 */
export const hasChosenMode = (): boolean => {
  try {
    return SecureStore.getItem(key) !== null;
  } catch {
    return false;
  }
};

/** Takes effect when the app starts again. `self-hosted` is stored too, as an answer. */
export const chooseBackendMode = async (mode: BackendMode) => {
  // A server household's unlock is read again when the app is back on that server.
  entitlement.setHousehold(false);
  await SecureStore.setItemAsync(key, mode);
};

/** Stores the choice and starts the app again, so nothing runs on the old one. */
export const keepOnDevice = async () => {
  await chooseBackendMode("local");
  await reloadAppAsync("Keeping everything on this device");
};

/** The grown-up's phone will manage a child's device over the home network. */
export const manageChildDevice = async () => {
  await chooseBackendMode("lan");
  await reloadAppAsync("Managing a child's device");
};

/** Back to the first question, before any device was paired. */
export const leaveLanMode = async () => {
  await SecureStore.deleteItemAsync(key);
  await reloadAppAsync("Back to the first question");
};

/** Android: a grown-up can change the mode from Settings, behind the PIN. */
export const canSwitchMode = true;

/**
 * Stores the mode and starts the app again on it. Nothing is deleted: each mode
 * keeps its own library, account and paired devices, and switching back finds
 * them as they were.
 */
export const switchBackendMode = async (mode: BackendMode) => {
  await chooseBackendMode(mode);
  await reloadAppAsync(`Switching to ${mode}`);
};

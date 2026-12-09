/**
 * Which backend this install uses, read once at start, like the server address.
 * Web: the page belongs to its server, so only `self-hosted` is ever used.
 */
import type { BackendMode } from "./types.ts";

/** The web app is its server's: there is no device library to keep things in. */
export const canKeepOnDevice = false;

export const readBackendMode = (): BackendMode => "self-hosted";

/** The web page is its server's: there is nothing to choose. */
export const hasChosenMode = (): boolean => true;

export const chooseBackendMode = async (_mode: BackendMode) => {};

export const keepOnDevice = async () => {};

export const manageChildDevice = async () => {};

export const leaveLanMode = async () => {};

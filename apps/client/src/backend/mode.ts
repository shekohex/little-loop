/**
 * Which backend this install uses, read once at start, like the server address.
 * Web: the page belongs to its server, so only `self-hosted` is ever used.
 * Nothing in the UI changes it yet.
 */
import type { BackendMode } from "./types.ts";

export const readBackendMode = (): BackendMode => "self-hosted";

export const chooseBackendMode = async (_mode: BackendMode) => {};

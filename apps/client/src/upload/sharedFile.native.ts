/**
 * Videos shared to the app from another app's share sheet. The activity keeps the
 * addresses Android granted (`modules/share-intake`); nothing is read until a
 * parent has entered the PIN and `add-video` asks for them, and then each clip is
 * copied into the app's cache, within the same limits as a picked one.
 */
import { maxUploadBytes } from "@littleloop/shared/library";
import { requireNativeModule } from "expo";
import { cachedFile, discardCopy, type PickedFile, unreadFile } from "./source.native";

interface Entry {
  readonly name: string;
  readonly size: number;
  readonly uri: string | null;
  readonly problem: "unreadable" | "too-large" | "storage" | null;
}

const native = requireNativeModule<{
  count(): number;
  clear(): void;
  copy(maxBytes: number): Promise<Entry[]>;
}>("ShareIntake");

export interface Shared {
  /** Ready to be added. One that is too large is listed, so the screen can say so. */
  readonly files: PickedFile[];
  /** Why some could not be copied, if any could not. */
  readonly problem: "unreadable" | "storage" | null;
}

/**
 * Copied, or still copying, and not on a screen yet. Kept here and not by the screen that asked: the
 * router can replace that screen while large clips are still copying.
 */
let pending: Promise<Shared> | null = null;

const discard = (taken: Promise<Shared> | null) =>
  void taken?.then((shared) => shared.files.forEach(discardCopy));

export const dropSharedFiles = () => {
  native.clear();
  discard(pending);
  pending = null;
};

export const sharedFilesWaiting = () => pending !== null || native.count() > 0;

const copy = async (): Promise<Shared> => {
  const entries = await native.copy(maxUploadBytes);
  const files = entries.flatMap((entry) => {
    if (entry.uri) return [cachedFile(entry.uri, entry.name)];
    return entry.problem === "too-large" ? [unreadFile(entry.name, entry.size)] : [];
  });
  const has = (problem: Entry["problem"]) => entries.some((entry) => entry.problem === problem);
  return {
    files,
    problem: has("storage") ? "storage" : has("unreadable") ? "unreadable" : null,
  };
};

/** Copies what was shared, or joins the copy already under way. `null` if nothing is waiting. */
export const copySharedFiles = (): Promise<Shared> | null => {
  if (native.count() > 0) {
    // A newer share replaces one that no screen took.
    discard(pending);
    pending = copy().catch((): Shared => ({ files: [], problem: "storage" }));
  }
  return pending;
};

/** `true` for the one screen that gets these: it owns the copies from now on. */
export const claimSharedFiles = (taken: Promise<Shared>) => {
  if (pending !== taken) return false;
  pending = null;
  return true;
};

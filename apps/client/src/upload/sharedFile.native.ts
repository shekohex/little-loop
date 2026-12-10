/**
 * Videos shared to the app from another app's share sheet. The activity keeps the
 * addresses Android granted (`modules/share-intake`); nothing is read until a
 * parent has entered the PIN and `add-video` asks for them, and then each clip is
 * copied into the app's cache, within the same limits as a picked one.
 */
import { maxUploadBytes } from "@littleloop/shared/library";
import { requireNativeModule } from "expo";
import { cachedFile, type PickedFile, unreadFile } from "./source.native";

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

export const dropSharedFiles = () => native.clear();

export const sharedFilesWaiting = () => native.count() > 0;

/** What was shared, once: whoever takes them owns the copies. `null` if nothing is waiting. */
export const takeSharedFiles = async (): Promise<Shared | null> => {
  if (!sharedFilesWaiting()) return null;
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

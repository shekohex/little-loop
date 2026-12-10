/**
 * Videos shared to the app from another app's share sheet. Android hands over
 * `content://` addresses the app may read for as long as it runs, so each clip is
 * copied into the app's cache at once. They then wait, in memory only, until a
 * parent has entered the PIN and `add-video` takes them, like picked files.
 */
import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { cachedFile, discardCopy, type PickedFile } from "./source.native";

export interface SharedItem {
  readonly uri: string;
  readonly name: string | undefined;
}

let waiting: PickedFile[] = [];

const copy = async ({ uri, name }: SharedItem) => {
  const folder = new Directory(Paths.cache, "shared");
  folder.create({ intermediates: true, idempotent: true });
  const given = name?.trim() || "video.mp4";
  const dot = given.lastIndexOf(".");
  const extension =
    dot < 0
      ? "mp4"
      : given
          .slice(dot + 1)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
  const target = new File(folder, `${randomUUID()}.${extension || "mp4"}`);
  await new File(uri).copy(target);
  return cachedFile(target.uri, given);
};

export const dropSharedFiles = () => {
  for (const file of waiting) discardCopy(file);
  waiting = [];
};

/**
 * One at a time, so a long share does not hold every clip open at once. A clip that
 * cannot be read is left out; `false` if none of them could be.
 */
export const stageSharedFiles = async (items: ReadonlyArray<SharedItem>) => {
  dropSharedFiles();
  const staged: PickedFile[] = [];
  for (const item of items) {
    try {
      staged.push(await copy(item));
    } catch {
      // The others may still be readable.
    }
  }
  waiting = staged;
  return staged.length > 0;
};

/** What was shared, once: whoever takes them owns the files. */
export const takeSharedFiles = () => {
  const files = waiting;
  waiting = [];
  return files;
};

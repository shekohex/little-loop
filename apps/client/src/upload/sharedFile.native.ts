/**
 * A video shared to the app from another app's share sheet. Android hands over a
 * `content://` address the app may read for as long as it runs, so the clip is
 * copied into the app's cache at once. It then waits, in memory only, until a
 * parent has entered the PIN and `add-video` takes it, like a picked file.
 */
import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { cachedFile, type PickedFile } from "./source.native";

let waiting: PickedFile | null = null;

const forget = () => {
  if (!waiting?.uri) return;
  try {
    const file = new File(waiting.uri);
    if (file.exists) file.delete();
  } catch {
    // The cache is the system's to clear anyway.
  }
};

/** `false` if the clip could not be read. */
export const stageSharedFile = async (uri: string, name: string | undefined) => {
  forget();
  waiting = null;
  try {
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
    waiting = cachedFile(target.uri, given);
    return true;
  } catch {
    return false;
  }
};

/** What was shared, once: whoever takes it owns the file. */
export const takeSharedFile = () => {
  const file = waiting;
  waiting = null;
  return file;
};

export const dropSharedFile = () => {
  forget();
  waiting = null;
};

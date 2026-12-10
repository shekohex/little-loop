import type { File } from "expo-file-system";

const discard = (file: File) => {
  try {
    if (file.exists) file.delete();
  } catch {
    // A document the app may read but not remove, or a leftover that is swept later.
  }
};

/**
 * Puts `from` where it is to be kept: a move where Android allows one, else a copy
 * (another volume, or a document the app may read but not remove). Both are
 * asynchronous, and the source is left alone until the destination holds all of it.
 */
export const takeFile = async (from: File, to: File) => {
  try {
    await from.move(to);
  } catch {
    try {
      await from.copy(to, { overwrite: true });
    } catch (error) {
      discard(to);
      throw error;
    }
    discard(from);
  }
};

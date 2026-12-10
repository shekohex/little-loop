/** Native: the picker copies the file into the app, which then reads it in parts. */
import { thumbnailTypes } from "@littleloop/shared/library";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";

export interface PickedFile {
  readonly name: string;
  readonly size: number;
  /** Where the app's own copy of it is, for a backend that keeps the file. Absent on the web. */
  readonly uri: string | null;
  readonly blob: Blob | null;
  readonly read: (start: number, end: number) => Promise<Blob | Uint8Array<ArrayBuffer>>;
}

const fileAt = (uri: string, name: string): PickedFile => {
  const file = new File(uri);
  return {
    name,
    size: file.size,
    uri,
    blob: null,
    read: async (start, end) => {
      const handle = file.open();
      try {
        handle.offset = start;
        // Awaited here, or the handle is closed before it is read.
        return await handle.readBytes(end - start);
      } finally {
        handle.close();
      }
    },
  };
};

const pick = async (type: string[], multiple = false): Promise<PickedFile[]> => {
  const result = await DocumentPicker.getDocumentAsync({
    type,
    multiple,
    copyToCacheDirectory: true,
  });
  return (result.assets ?? []).map((asset) => fileAt(asset.uri, asset.name));
};

const extensions: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "video/x-matroska": "mkv",
  "video/3gpp": "3gp",
};

/**
 * Android's photo picker: the system's own screen, which hands over only the
 * clips that were chosen. The app asks for no access to the gallery.
 */
export const pickVideosFromPhotos = async (): Promise<PickedFile[]> => {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["videos"],
    allowsMultipleSelection: true,
  });
  if (result.canceled) return [];
  return (result.assets ?? []).map((asset) => {
    const fromUri = decodeURIComponent(asset.uri.slice(asset.uri.lastIndexOf("/") + 1));
    const given = asset.fileName || fromUri;
    const extension = asset.mimeType ? extensions[asset.mimeType] : undefined;
    const name = /\.[A-Za-z0-9]{1,5}$/.test(given) || !extension ? given : `${given}.${extension}`;
    return fileAt(asset.uri, name);
  });
};

export const photoPickerAvailable = true;

/** A file the app copied into its own cache, as if it had been picked. */
export const cachedFile = (uri: string, name: string): PickedFile => fileAt(uri, name);

/** One that was refused before it was copied: there is only its name and size to show. */
export const unreadFile = (name: string, size: number): PickedFile => ({
  name,
  size,
  uri: null,
  blob: null,
  read: async () => {
    throw new Error("not copied");
  },
});

/** Frees the app's own copy of a picked file. Nothing outside the cache is touched. */
export const discardCopy = (file: PickedFile) => {
  if (!file.uri?.startsWith(Paths.cache.uri)) return;
  try {
    const copy = new File(file.uri);
    if (copy.exists) copy.delete();
  } catch {
    // The cache is the system's to clear anyway.
  }
};

export const pickVideos = () => pick(["video/*"], true);
export const pickPicture = async () => (await pick([...thumbnailTypes]))[0] ?? null;
export const pickZip = async () => (await pick(["application/zip"]))[0] ?? null;

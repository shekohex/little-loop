/** Native: the picker copies the file into the app, which then reads it in parts. */
import { thumbnailTypes } from "@littleloop/shared/library";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";

export interface PickedFile {
  readonly name: string;
  readonly size: number;
  /** Where the app's own copy of it is, for a backend that keeps the file. Absent on the web. */
  readonly uri: string | null;
  readonly blob: Blob | null;
  readonly read: (start: number, end: number) => Promise<Blob | Uint8Array<ArrayBuffer>>;
}

const pick = async (type: string[]): Promise<PickedFile | null> => {
  const result = await DocumentPicker.getDocumentAsync({ type, copyToCacheDirectory: true });
  const asset = result.assets?.[0];
  if (!asset) return null;
  const file = new File(asset.uri);
  return {
    name: asset.name,
    size: file.size,
    uri: asset.uri,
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

const extensions: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "video/x-matroska": "mkv",
  "video/3gpp": "3gp",
};

/**
 * Android's photo picker: the system's own screen, which hands over only the
 * clip that was chosen. The app asks for no access to the gallery.
 */
export const pickVideoFromPhotos = async (): Promise<PickedFile | null> => {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["videos"],
    allowsMultipleSelection: false,
  });
  const asset = result.assets?.[0];
  if (result.canceled || !asset) return null;
  const file = new File(asset.uri);
  const fromUri = decodeURIComponent(asset.uri.slice(asset.uri.lastIndexOf("/") + 1));
  const given = asset.fileName || fromUri;
  const extension = asset.mimeType ? extensions[asset.mimeType] : undefined;
  const name = /\.[A-Za-z0-9]{1,5}$/.test(given) || !extension ? given : `${given}.${extension}`;
  return {
    name,
    size: file.size,
    uri: asset.uri,
    blob: null,
    read: async (start, end) => {
      const handle = file.open();
      try {
        handle.offset = start;
        return await handle.readBytes(end - start);
      } finally {
        handle.close();
      }
    },
  };
};

export const photoPickerAvailable = true;

/** A file the app copied into its own cache, as if it had been picked. */
export const cachedFile = (uri: string, name: string): PickedFile => {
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
        return await handle.readBytes(end - start);
      } finally {
        handle.close();
      }
    },
  };
};

export const pickVideo = () => pick(["video/*"]);
export const pickPicture = () => pick([...thumbnailTypes]);
export const pickZip = () => pick(["application/zip"]);

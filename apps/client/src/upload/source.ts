/** Web: choosing files and reading them a part at a time. */
import { thumbnailTypes } from "@littleloop/shared/library";
import * as DocumentPicker from "expo-document-picker";

export interface PickedFile {
  readonly name: string;
  readonly size: number;
  /** Where the app's own copy of it is, for a backend that keeps the file. Absent on the web. */
  readonly uri: string | null;
  /** The browser's own handle. Absent in the native app. */
  readonly blob: Blob | null;
  readonly read: (start: number, end: number) => Promise<Blob | Uint8Array<ArrayBuffer>>;
}

export const fileFrom = (file: File): PickedFile => ({
  name: file.name,
  size: file.size,
  uri: null,
  blob: file,
  read: async (start, end) => file.slice(start, end),
});

const pick = async (type: string[], multiple = false): Promise<PickedFile[]> => {
  // `base64` would copy a whole video into a string before we saw it.
  const result = await DocumentPicker.getDocumentAsync({ type, multiple, base64: false });
  return (result.assets ?? []).flatMap((asset) => (asset.file ? [fileFrom(asset.file)] : []));
};

/** The browser has its own file chooser; there is no separate photo picker. */
export const pickVideosFromPhotos = async (): Promise<PickedFile[]> => [];

export const photoPickerAvailable = false;

/** The browser's own handle: there is no copy to free. */
export const discardCopy = (_file: PickedFile) => {};

export const pickVideos = () => pick(["video/*", ".mkv"], true);
export const pickPicture = async () => (await pick([...thumbnailTypes]))[0] ?? null;
export const pickZip = async () => (await pick(["application/zip", ".zip"]))[0] ?? null;

/** Web: choosing files and reading them a part at a time. */
import { thumbnailTypes } from "@littleloop/shared/library";
import * as DocumentPicker from "expo-document-picker";

export interface PickedFile {
  readonly name: string;
  readonly size: number;
  /** The browser's own handle. Absent in the native app. */
  readonly blob: Blob | null;
  readonly read: (start: number, end: number) => Promise<Blob | Uint8Array<ArrayBuffer>>;
}

const pick = async (type: string[]): Promise<PickedFile | null> => {
  // `base64` would copy a whole video into a string before we saw it.
  const result = await DocumentPicker.getDocumentAsync({ type, base64: false });
  const file = result.assets?.[0]?.file;
  if (!file) return null;
  return {
    name: file.name,
    size: file.size,
    blob: file,
    read: async (start, end) => file.slice(start, end),
  };
};

export const pickVideo = () => pick(["video/*", ".mkv"]);
export const pickPicture = () => pick([...thumbnailTypes]);
export const pickZip = () => pick(["application/zip", ".zip"]);

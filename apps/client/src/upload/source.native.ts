/** Native: the picker copies the file into the app, which then reads it in parts. */
import { thumbnailTypes } from "@littleloop/shared/library";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";

export interface PickedFile {
  readonly name: string;
  readonly size: number;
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

export const pickVideo = () => pick(["video/*"]);
export const pickPicture = () => pick([...thumbnailTypes]);
export const pickZip = () => pick(["application/zip"]);

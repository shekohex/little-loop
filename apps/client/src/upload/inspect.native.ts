import type { MediaFailure } from "@littleloop/shared";
import type { PickedFile } from "./source";

export type Inspection =
  | {
      readonly ok: true;
      readonly durationMs: number;
      readonly width: number;
      readonly height: number;
    }
  | { readonly ok: false; readonly failure: MediaFailure };

/** The app has no decoder to ask; the server inspects every file anyway. */
export const inspect = async (_file: PickedFile): Promise<Inspection | null> => null;

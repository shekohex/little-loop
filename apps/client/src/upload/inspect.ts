/**
 * Web: looks inside the file with Mediabunny before any of it is sent, so an
 * obvious refusal is instant. The server inspects it again and has the last word.
 */
import type { MediaFailure } from "@littleloop/shared";
import { maxDurationSeconds } from "@littleloop/shared/library";
import type { PickedFile } from "./source";

export type Inspection =
  | {
      readonly ok: true;
      readonly durationMs: number;
      readonly width: number;
      readonly height: number;
    }
  | { readonly ok: false; readonly failure: MediaFailure };

/** `null` when this device cannot look, which leaves it to the server. */
export const inspect = async (file: PickedFile): Promise<Inspection | null> => {
  if (!file.blob) return null;
  const { BlobSource, Input, MATROSKA, MP4, QTFF, WEBM } = await import("mediabunny");
  const input = new Input({
    source: new BlobSource(file.blob),
    formats: [MP4, QTFF, WEBM, MATROSKA],
  });
  try {
    if (!(await input.canRead())) return { ok: false, failure: "unsupported-format" };
    const track = await input.getPrimaryVideoTrack();
    if (!track) return { ok: false, failure: "no-video" };
    const seconds = (await input.getDurationFromMetadata()) ?? (await input.computeDuration());
    if (seconds > maxDurationSeconds) return { ok: false, failure: "too-long" };
    return {
      ok: true,
      durationMs: Math.round(seconds * 1000),
      width: await track.getDisplayWidth(),
      height: await track.getDisplayHeight(),
    };
  } catch {
    return { ok: false, failure: "damaged" };
  } finally {
    input.dispose();
  }
};

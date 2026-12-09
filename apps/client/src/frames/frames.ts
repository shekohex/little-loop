/**
 * Web: stills from a video, decoded in the browser with Mediabunny. Only the
 * ranges needed are fetched from the private stream.
 */
import type { MediaSource } from "../backend/types.ts";

export interface Still {
  /** For showing it. */
  readonly uri: string;
  /** What gets sent if the parent picks it. */
  readonly picture: Blob | Uint8Array<ArrayBuffer>;
  /** Of the picture, which has the video's shape. Only Android says. */
  readonly width?: number;
  readonly height?: number;
}

export interface Frames {
  readonly seconds: number;
  readonly at: (seconds: number) => Promise<Still | null>;
  readonly close: () => void;
}

const longestSide = 720;

const encode = (canvas: HTMLCanvasElement | OffscreenCanvas) =>
  "convertToBlob" in canvas
    ? canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 })
    : new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));

/** `null` when this browser cannot decode the video itself. */
export const openFrames = async (source: MediaSource): Promise<Frames | null> => {
  const { CanvasSink, Input, MP4, UrlSource } = await import("mediabunny");
  const input = new Input({
    source: new UrlSource(new URL(source.uri, window.location.href).href),
    formats: [MP4],
  });
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) {
    input.dispose();
    return null;
  }
  const width = await track.getDisplayWidth();
  const height = await track.getDisplayHeight();
  const scale = Math.min(1, longestSide / Math.max(width, height));
  const sink = new CanvasSink(track, {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
    fit: "fill",
  });
  const made: string[] = [];
  let closed = false;

  return {
    seconds: (await input.getDurationFromMetadata()) ?? (await input.computeDuration()),
    at: async (seconds) => {
      const frame = await sink.getCanvas(seconds);
      const picture = frame && (await encode(frame.canvas));
      if (!picture || closed) return null;
      const uri = URL.createObjectURL(picture);
      made.push(uri);
      return { uri, picture };
    },
    close: () => {
      closed = true;
      for (const uri of made) URL.revokeObjectURL(uri);
      input.dispose();
    },
  };
};

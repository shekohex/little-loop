/**
 * Android: stills from a video, taken by the system's frame reader from the
 * private stream, which is only read where a frame is wanted.
 */
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { createVideoPlayer, type VideoPlayer } from "expo-video";
import type { MediaSource } from "../backend/types.ts";
import { cappedBuffer } from "../media/buffer.ts";
import type { Frames, Still } from "./frames.ts";

export type { Frames, Still };

const longestSide = 720;
const patienceMs = 20_000;

/** The length, once the player knows it; `null` if the video will not open. */
const lengthOf = (player: VideoPlayer) =>
  new Promise<number | null>((done) => {
    const finish = (seconds: number | null) => {
      clearTimeout(patience);
      listener.remove();
      done(seconds);
    };
    const patience = setTimeout(() => finish(null), patienceMs);
    const listener = player.addListener("statusChange", ({ status }) => {
      if (status === "readyToPlay") finish(player.duration);
      else if (status === "error") finish(null);
    });
  });

export const openFrames = async (source: MediaSource): Promise<Frames | null> => {
  // Never played or shown: it only holds the source and its credential.
  const player = createVideoPlayer(null);
  if (cappedBuffer) player.bufferOptions = cappedBuffer;
  const length = lengthOf(player);
  await player.replaceAsync(source);
  const seconds = await length;
  if (!seconds) {
    player.release();
    return null;
  }
  const made: File[] = [];
  let closed = false;

  return {
    seconds,
    at: async (at) => {
      const [frame] = await player.generateThumbnailsAsync(at, {
        maxWidth: longestSide,
        maxHeight: longestSide,
      });
      if (!frame || closed) return null;
      const image = await ImageManipulator.manipulate(frame).renderAsync();
      const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
      const file = new File(saved.uri);
      made.push(file);
      return {
        uri: saved.uri,
        picture: await file.bytes(),
        width: saved.width,
        height: saved.height,
      };
    },
    close: () => {
      closed = true;
      player.release();
      for (const file of made) if (file.exists) file.delete();
    },
  };
};

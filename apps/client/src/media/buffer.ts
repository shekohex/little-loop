/**
 * How much of a video the player may hold in memory ahead of the playhead.
 *
 * ExoPlayer's default is to keep filling its buffer to ~130 MB of a high-bitrate
 * file (and the longer of 20 s of media and its size limit when both apply). On
 * a 24 Mbps, 138 MB clip, opening the video's screen took Android's Java heap
 * from 27 MB to 148 MB and crashed the app with an `OutOfMemoryError`. Capping the
 * buffer's size keeps the heap flat for any bitrate: 16 MiB is about five seconds
 * of a 24 Mbps clip, and far more than a normal one needs. It is a crash fix, not
 * tuning: the clip plays the same, from a file on the device or the loopback relay.
 *
 * Applied wherever a player is made: the feed (`feed/stage.native.tsx`), the
 * preview (`components/Player.tsx`) and the picture frames (`frames/frames.native.ts`).
 * The feed also holds the two neighbouring videos ready, with far less each: only
 * their start is wanted until the child swipes to one.
 */
import type { BufferOptions } from "expo-video";
import { Platform } from "react-native";

const cap: BufferOptions = {
  maxBufferBytes: 16 * 1024 * 1024,
  preferredForwardBufferDuration: 10,
};

const waitingCap: BufferOptions = {
  maxBufferBytes: 4 * 1024 * 1024,
  preferredForwardBufferDuration: 3,
};

/** For a player that is only waiting its turn. */
export const preloadBuffer: BufferOptions | null = Platform.OS === "android" ? waitingCap : null;

/** Assign to `player.bufferOptions` (Android; the web's player has no such buffer). */
export const cappedBuffer: BufferOptions | null = Platform.OS === "android" ? cap : null;

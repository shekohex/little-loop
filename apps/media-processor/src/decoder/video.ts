/**
 * Turns whatever a parent uploaded into the one form every device can stream:
 * H.264 and AAC in an MP4 whose index comes first, plus a still picture.
 *
 * Mediabunny reads and writes the containers. Where the picture or sound has to
 * be decoded or re-encoded, `@mediabunny/server` does it with FFmpeg's
 * libraries.
 */

import { stat } from "node:fs/promises";
import { join } from "node:path";
import {
  Conversion,
  type ConversionAudioOptions,
  type ConversionVideoOptions,
  FilePathSource,
  FilePathTarget,
  Input,
  MATROSKA,
  MP4,
  Mp4OutputFormat,
  Output,
  QTFF,
  Quality,
  UnsupportedInputFormatError,
  VideoSampleSink,
  WEBM,
} from "mediabunny";
import sharp from "sharp";
import type { Task, TaskResult } from "../protocol.ts";

/** Anything larger is scaled down: phones gain nothing and may stutter. */
const longestSide = 1920;
const thumbnailSide = 640;

/** H.264 profiles with 8-bit 4:2:0 pictures, which every phone decodes. */
const playableAvc = /^avc[13]\.(42|4d|58|64)/i;

/** Containers only: no playlists, so a file cannot send us anywhere else. */
const formats = [MP4, QTFF, WEBM, MATROSKA];

const refuse = (failure: Extract<TaskResult, { ok: false }>["failure"], detail: string) =>
  ({ ok: false, failure, detail }) satisfies TaskResult;

const open = (path: string) => new Input({ source: new FilePathSource(path), formats });

/** Decodes the frame showing at `seconds`, as an upright JPEG. */
const stillAt = async (input: Input, seconds: number) => {
  const track = await input.getPrimaryVideoTrack();
  if (!track) return null;
  const sample = await new VideoSampleSink(track).getSample(seconds);
  if (!sample) return null;
  try {
    const options = { format: "RGBA" } as const;
    const pixels = new Uint8Array(sample.allocationSize(options));
    await sample.copyTo(pixels, options);
    const scale = Math.min(1, thumbnailSide / Math.max(sample.displayWidth, sample.displayHeight));
    const raw = { width: sample.codedWidth, height: sample.codedHeight, channels: 4 } as const;
    return sharp(pixels, { raw })
      .rotate(sample.rotation)
      .resize(Math.round(sample.displayWidth * scale), Math.round(sample.displayHeight * scale), {
        fit: "fill",
      })
      .flatten()
      .jpeg({ quality: 82 });
  } finally {
    sample.close();
  }
};

const convert = async (directory: string, limits: Task["limits"]): Promise<TaskResult> => {
  const source = join(directory, "source");
  const target = join(directory, "video.mp4");
  const input = open(source);

  const track = await input.getPrimaryVideoTrack();
  if (!track) return refuse("no-video", "no video track");
  const codec = await track.getCodec();
  const profile = await track.getCodecParameterString();
  const sound = await input.getPrimaryAudioTrack();
  const soundCodec = sound ? await sound.getCodec() : null;
  const width = await track.getDisplayWidth();
  const height = await track.getDisplayHeight();
  const duration = (await input.getDurationFromMetadata()) ?? (await input.computeDuration());

  if (!codec || Math.min(width, height) < 16 || Math.max(width, height) > 8192) {
    return refuse("unsupported-format", `video ${codec ?? "unknown"} ${width}x${height}`);
  }
  if (!Number.isFinite(duration) || duration <= 0) return refuse("damaged", "no duration");
  if (duration > limits.maxDurationSeconds) {
    return refuse("too-long", `${Math.round(duration)} seconds`);
  }

  const copyVideo =
    codec === "avc" && playableAvc.test(profile ?? "") && Math.max(width, height) <= longestSide;
  const copySound = soundCodec === "aac" || soundCodec === "mp3";
  if (!copyVideo && !(await track.canDecode())) {
    return refuse("unsupported-format", `cannot decode ${profile ?? codec}`);
  }
  if (sound && !copySound && !(await sound.canDecode())) {
    return refuse("unsupported-format", `cannot decode ${soundCodec ?? "unknown"} sound`);
  }

  const video: ConversionVideoOptions = copyVideo
    ? {}
    : {
        codec: "avc",
        quality: new Quality("high"),
        forceTranscode: true,
        ...(Math.max(width, height) <= longestSide
          ? {}
          : width >= height
            ? { width: longestSide }
            : { height: longestSide }),
      };
  const audio: ConversionAudioOptions = copySound
    ? {}
    : { codec: "aac", bitrate: 128_000, forceTranscode: true };

  const conversion = await Conversion.init({
    input,
    // "reserve" puts the index at the front without holding the file in memory.
    output: new Output({
      format: new Mp4OutputFormat({ fastStart: "reserve" }),
      target: new FilePathTarget(target),
    }),
    tracks: "primary",
    video,
    audio,
    // Drop the camera's metadata, which can say where the child was.
    tags: {},
    showWarnings: false,
  });
  const lost = conversion.discardedTracks.find(
    (discarded) => discarded.reason !== "discarded_by_user",
  );
  if (!conversion.isValid || lost) {
    return refuse("unsupported-format", lost?.reason ?? "cannot convert");
  }
  await conversion.execute();

  const result = open(target);
  const produced = await result.computeDuration();
  // A file cut short still has an index promising the whole length.
  if (duration - produced > Math.max(0.5, duration * 0.03)) {
    return refuse("damaged", `only ${produced.toFixed(1)} of ${duration.toFixed(1)} seconds`);
  }
  // Decoding frames across the file is what shows the pictures are there.
  const stills = await Promise.all([0.1, 0.5, 0.95].map((at) => stillAt(result, produced * at)));
  const [first] = stills;
  if (!first || stills.includes(null)) return refuse("damaged", "frames cannot be decoded");
  await first.toFile(join(directory, "thumbnail.jpg"));

  const shown = await result.getPrimaryVideoTrack();
  const { size } = await stat(target);
  return {
    ok: true,
    outputs: ["video.mp4", "thumbnail.jpg"],
    video: {
      durationMs: Math.round(produced * 1000),
      width: (await shown?.getDisplayWidth()) ?? width,
      height: (await shown?.getDisplayHeight()) ?? height,
      videoCodec: "avc",
      audioCodec: sound ? (copySound ? soundCodec : "aac") : null,
    },
    note: `${copyVideo ? "remuxed" : `transcoded ${codec}`}${
      sound && !copySound ? `, sound ${soundCodec} to aac` : ""
    }, ${size} bytes`,
  };
};

export const processVideo = async (directory: string, limits: Task["limits"]) => {
  try {
    return await convert(directory, limits);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return refuse(
      error instanceof UnsupportedInputFormatError ? "unsupported-format" : "damaged",
      detail.slice(0, 300),
    );
  }
};

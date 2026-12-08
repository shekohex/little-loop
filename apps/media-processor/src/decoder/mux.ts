/**
 * Puts a downloaded picture (`video`) and sound (`audio`) into one MP4 without
 * re-encoding either. Without `audio`, the sound is looked for beside the
 * picture, as in MPEG-TS segments. The result goes through the ordinary check
 * and conversion afterwards.
 */
import { stat } from "node:fs/promises";
import { join } from "node:path";
import {
  ADTS,
  EncodedAudioPacketSource,
  type EncodedPacket,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  FilePathSource,
  FilePathTarget,
  Input,
  type InputTrack,
  MP4,
  MPEG_TS,
  Mp4OutputFormat,
  Output,
  QTFF,
} from "mediabunny";
import type { TaskResult } from "../protocol.ts";

const open = (path: string) =>
  new Input({ source: new FilePathSource(path), formats: [MP4, QTFF, MPEG_TS, ADTS] });

/** A track's packets, and how to hand one to the output. */
const feed = (
  track: InputTrack,
  add: (packet: EncodedPacket, first: boolean) => Promise<void>,
  close: () => void,
) => {
  const packets = new EncodedPacketSink(track).packets();
  let first = true;
  let next: Promise<IteratorResult<EncodedPacket>> = packets.next();
  return {
    peek: async () => (await next).value as EncodedPacket | undefined,
    send: async () => {
      const { value } = await next;
      if (!value) return;
      await add(value as EncodedPacket, first);
      first = false;
      next = packets.next();
    },
    close,
  };
};

const mux = async (directory: string): Promise<TaskResult> => {
  const picture = open(join(directory, "video"));
  const apart = await stat(join(directory, "audio")).then(
    () => true,
    () => false,
  );
  const sound = apart ? open(join(directory, "audio")) : picture;
  const videoTrack = await picture.getPrimaryVideoTrack();
  const audioTrack = await sound.getPrimaryAudioTrack();
  const videoCodec = await videoTrack?.getCodec();
  const audioCodec = await audioTrack?.getCodec();
  if (!videoTrack || !videoCodec) {
    return { ok: false, failure: "no-video", detail: "no video track" };
  }

  const target = join(directory, "muxed.mp4");
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false }),
    target: new FilePathTarget(target),
  });
  const videoSource = new EncodedVideoPacketSource(videoCodec);
  output.addVideoTrack(videoSource, { rotation: await videoTrack.getRotation() });
  const audioSource = audioCodec ? new EncodedAudioPacketSource(audioCodec) : null;
  if (audioSource) output.addAudioTrack(audioSource);
  await output.start();

  const videoConfig = await videoTrack.getDecoderConfig();
  const feeds = [
    feed(
      videoTrack,
      (packet, first) =>
        videoSource.add(packet, first && videoConfig ? { decoderConfig: videoConfig } : undefined),
      () => videoSource.close(),
    ),
  ];
  if (audioTrack && audioSource) {
    const audioConfig = await audioTrack.getDecoderConfig();
    feeds.push(
      feed(
        audioTrack,
        (packet, first) =>
          audioSource.add(
            packet,
            first && audioConfig ? { decoderConfig: audioConfig } : undefined,
          ),
        () => audioSource.close(),
      ),
    );
  }

  // Whichever is behind goes next, so neither track piles up in memory.
  while (feeds.length > 0) {
    const heads = await Promise.all(feeds.map(async (item) => ({ item, at: await item.peek() })));
    for (const { item, at } of heads) {
      if (at) continue;
      item.close();
      feeds.splice(feeds.indexOf(item), 1);
    }
    const [behind] = heads
      .filter((head) => head.at)
      .sort((a, b) => (a.at?.timestamp ?? 0) - (b.at?.timestamp ?? 0));
    await behind?.item.send();
  }
  await output.finalize();

  const { size } = await stat(target);
  return {
    ok: true,
    outputs: ["muxed.mp4"],
    note: `${videoCodec}${audioCodec ? ` + ${audioCodec}` : ", silent"}, ${size} bytes`,
  };
};

export const processMux = async (directory: string): Promise<TaskResult> => {
  try {
    return await mux(directory);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, failure: "damaged", detail: detail.slice(0, 300) };
  }
};

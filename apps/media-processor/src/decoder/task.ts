/**
 * One file, in a process of its own: `node task.ts <kind> <directory> <limits>`.
 * A file that crashes a decoder, loops or eats memory takes only this process
 * with it.
 */

import { writeFile } from "node:fs/promises";
import { setPriority } from "node:os";
import { join } from "node:path";
import { registerMediabunnyServer } from "@mediabunny/server";
import * as NodeAv from "node-av";
import type { Lane, Task } from "../protocol.ts";
import { processImage } from "./image.ts";
import { processMux } from "./mux.ts";
import { processPack } from "./pack.ts";
import { processVideo } from "./video.ts";

// On Linux arm64 FFmpeg offers a Rockchip hardware encoder first, which fails
// everywhere else. Software H.264 behaves the same on every host.
const findEncoder = NodeAv.Codec.findEncoder.bind(NodeAv.Codec);
NodeAv.Codec.findEncoder = (id) =>
  (id === NodeAv.AV_CODEC_ID_H264
    ? NodeAv.Codec.findEncoderByName(NodeAv.FF_ENCODER_LIBX264)
    : null) ?? findEncoder(id);
registerMediabunnyServer({ hardwareContext: null });

// The server beside us matters more than how soon a video is ready.
setPriority(10);

const [kind, directory, limits] = process.argv.slice(2) as [Lane, string, string];
const result =
  kind === "video"
    ? await processVideo(directory, JSON.parse(limits) as Task["limits"])
    : kind === "mux"
      ? await processMux(directory)
      : kind === "pack"
        ? await processPack(directory)
        : await processImage(directory);
await writeFile(join(directory, "result.json"), JSON.stringify(result));
process.exit(0);

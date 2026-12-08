/**
 * A picture a parent chose as a thumbnail. Only what survives being decoded and
 * written again is ever shown: upright, small, and without metadata.
 */
import { join } from "node:path";
import sharp from "sharp";
import type { TaskResult } from "../protocol.ts";

const accepted = new Set(["jpeg", "png", "webp"]);

export const processImage = async (directory: string): Promise<TaskResult> => {
  try {
    const image = sharp(join(directory, "source"), {
      limitInputPixels: 40_000_000,
      failOn: "warning",
    });
    const { format, width, height } = await image.metadata();
    if (!accepted.has(format ?? "") || Math.min(width ?? 0, height ?? 0) < 64) {
      return { ok: false, failure: "unsupported-format", detail: `${format} ${width}x${height}` };
    }
    await image
      .rotate()
      .resize(720, 720, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 84 })
      .toFile(join(directory, "thumbnail.jpg"));
    return { ok: true, outputs: ["thumbnail.jpg"], note: `from ${format} ${width}x${height}` };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, failure: "damaged", detail: detail.slice(0, 300) };
  }
};

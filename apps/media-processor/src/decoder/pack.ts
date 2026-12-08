/**
 * A sprite pack's zip, taken apart where nothing else can be reached. It must
 * hold `pack.json` and the pictures it names. Every picture is decoded and
 * written again as WebP, and the answer in `answer.json` describes only what
 * was written.
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as Schema from "effect/Schema";
import sharp from "sharp";
import type { OutputName, TaskResult } from "../protocol.ts";
import { unzip, ZipRefused } from "./zip.ts";

const maxAnimations = 32;
const maxSide = 4096;
const maxFrames = 64;
const maxCell = 1024;
const slots = [
  "mascot.idle",
  "mascot.wave",
  "timesup.sleep",
  "celebrate.hop",
  "pin.wrong",
  "pin.success",
  "album.open",
  "empty.state",
  "loading",
  "offline",
  "error.generic",
  "pairing.waiting",
  "parent.done",
  "confetti.burst",
];

const whole = (minimum: number, maximum: number) =>
  Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum, maximum }));
const within = (minimum: number, maximum: number) =>
  Schema.Number.check(Schema.isBetween({ minimum, maximum }));
const text = (max: number) => Schema.NonEmptyString.check(Schema.isMaxLength(max));

const Manifest = Schema.Struct({
  format: Schema.Literal("littleloop.spritepack/1"),
  id: Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9-]{0,63}$/)),
  version: whole(1, 1_000_000_000),
  name: Schema.Struct({ "ar-EG": text(80), en: text(80) }),
  author: text(120),
  animations: Schema.Record(
    Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9._-]{0,63}$/)),
    Schema.Struct({
      atlas: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.(webp|png)$/)),
      cell: Schema.Struct({ w: whole(1, maxCell), h: whole(1, maxCell) }),
      columns: whole(1, maxFrames),
      frames: whole(1, maxFrames),
      fps: whole(1, 60),
      playback: Schema.Literals(["loop", "once", "once-hold"]),
      anchor: Schema.Struct({ x: within(0, 1), y: within(0, 1) }),
      still: whole(0, maxFrames - 1),
    }),
  ),
  slots: Schema.Record(Schema.String, Schema.String),
});

class Refused extends Error {
  readonly reason: string;

  constructor(reason: string, detail: string) {
    super(detail);
    this.reason = reason;
  }
}

const readManifest = (bytes: Buffer) => {
  if (bytes.length > 128 * 1024) throw new Refused("bad-manifest", "pack.json is too large");
  let manifest: typeof Manifest.Type;
  try {
    manifest = Schema.decodeUnknownSync(Manifest)(JSON.parse(bytes.toString("utf8")));
  } catch (error) {
    throw new Refused("bad-manifest", (error as Error).message);
  }
  const animations = Object.entries(manifest.animations);
  if (animations.length === 0) throw new Refused("bad-manifest", "no animations");
  if (animations.length > maxAnimations) {
    throw new Refused("bad-manifest", `${animations.length} animations`);
  }
  for (const [key, animation] of animations) {
    if (animation.still >= animation.frames) {
      throw new Refused("bad-manifest", `${key}: still is not one of its frames`);
    }
  }
  const chosen = Object.entries(manifest.slots);
  if (chosen.length === 0) throw new Refused("bad-manifest", "no slots");
  for (const [slot, key] of chosen) {
    if (!slots.includes(slot)) throw new Refused("bad-manifest", `unknown slot ${slot}`);
    if (!Object.hasOwn(manifest.animations, key)) {
      throw new Refused("bad-manifest", `${slot} names no animation: ${key}`);
    }
  }
  return manifest;
};

const pngStart = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** The size of a real PNG or WebP still picture, from its header. */
const measure = async (name: string, bytes: Buffer) => {
  // Checked before the image library sees it, so no other loader ever runs.
  const webp =
    bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP";
  if (!webp && !bytes.subarray(0, 8).equals(pngStart)) {
    throw new Refused("bad-image", `${name} is not a PNG or WebP picture`);
  }
  const found = await sharp(bytes, { limitInputPixels: false })
    .metadata()
    .catch(() => {
      throw new Refused("bad-image", `${name} is damaged`);
    });
  if ((found.pages ?? 1) > 1) throw new Refused("bad-image", `${name} is animated`);
  if (found.width > maxSide || found.height > maxSide) {
    throw new Refused("image-too-large", `${name} is ${found.width}x${found.height}`);
  }
  return { width: found.width, height: found.height };
};

const take = async (directory: string) => {
  const files = unzip(await readFile(join(directory, "source")), {
    entries: maxAnimations + 8,
    fileBytes: 20 * 1024 ** 2,
    totalBytes: 64 * 1024 ** 2,
  });
  const document = files.get("pack.json");
  if (!document) throw new Refused("missing-manifest", "no pack.json at the root of the zip");
  const sizes = new Map<string, { width: number; height: number }>();
  for (const [name, bytes] of files) {
    if (name === "pack.json") continue;
    if (name.startsWith(".") || !/\.(webp|png)$/.test(name)) {
      throw new Refused("unexpected-file", name.slice(0, 120));
    }
    sizes.set(name, await measure(name.slice(0, 120), bytes));
  }
  const manifest = readManifest(document);

  const numbers = new Map<string, number>();
  for (const [key, animation] of Object.entries(manifest.animations)) {
    const { atlas, cell, columns, frames } = animation;
    const size = sizes.get(atlas);
    if (!size) throw new Refused("bad-manifest", `${key}: ${atlas} is not in the zip`);
    const width = columns * cell.w;
    const height = Math.ceil(frames / columns) * cell.h;
    if (size.width !== width || size.height !== height) {
      throw new Refused(
        "size-mismatch",
        `${atlas} is ${size.width}x${size.height}; ${key} needs ${width}x${height}`,
      );
    }
    if (!numbers.has(atlas)) numbers.set(atlas, numbers.size);
  }

  const outputs: OutputName[] = [];
  for (const [atlas, number] of numbers) {
    const name: OutputName = `atlas-${number}.webp`;
    await sharp(files.get(atlas), { limitInputPixels: maxSide * maxSide, failOn: "warning" })
      .webp({ quality: 90, alphaQuality: 100, effort: 4 })
      .toFile(join(directory, name))
      .catch(() => {
        throw new Refused("bad-image", `${atlas} could not be decoded`);
      });
    outputs.push(name);
  }

  const pack = {
    id: manifest.id,
    version: manifest.version,
    name: manifest.name,
    author: manifest.author,
    animations: Object.fromEntries(
      Object.entries(manifest.animations).map(([key, animation]) => [
        key,
        { ...animation, atlas: numbers.get(animation.atlas) },
      ]),
    ),
    slots: manifest.slots,
  };
  return { verdict: { ok: true, pack }, outputs };
};

export const processPack = async (directory: string): Promise<TaskResult> => {
  let result: { verdict: object; outputs: OutputName[] };
  try {
    result = await take(directory);
  } catch (error) {
    if (!(error instanceof Refused) && !(error instanceof ZipRefused)) {
      const detail = error instanceof Error ? error.message : String(error);
      return { ok: false, failure: "internal", detail: detail.slice(0, 300) };
    }
    const verdict = { ok: false, reason: error.reason, detail: error.message.slice(0, 300) };
    result = { verdict, outputs: [] };
  }
  await writeFile(join(directory, "answer.json"), JSON.stringify(result.verdict));
  return {
    ok: true,
    outputs: ["answer.json", ...result.outputs],
    note: `${result.outputs.length} atlases`,
  };
};

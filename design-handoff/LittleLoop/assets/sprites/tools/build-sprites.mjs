import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { confettiFrames } from "./confetti.mjs";

// Reuse the workspace's image encoder without adding an app dependency.
const require = createRequire(new URL("../../../../../apps/media-processor/package.json", import.meta.url));
const sharp = require("sharp");
const path = (file) => fileURLToPath(new URL(`../${file}`, import.meta.url));
const cellSize = 512;
const previewSize = 320;
const maxAtlasBytes = 400_000;
const run = promisify(execFile);

const sheets = {
  "elephant-idle-blink": {
    grid: [4, 2], fps: 8, loop: true, feet: true, delays: { 0: 590, 7: 300 },
  },
  "elephant-wave": {
    grid: [4, 2], fps: 8, loop: true, feet: true, delays: { 0: 230, 7: 180 },
  },
  "elephant-yawn-sleep": {
    grid: [4, 3], fps: 8, loop: false, feet: true, delays: { 0: 280, 4: 210, 11: 900 },
  },
  "chick-hop-celebrate": {
    grid: [4, 2], fps: 10, loop: true, delays: { 0: 210, 7: 140 },
    lift: [0, 0, 10, 43, 66, 38, 0, 0],
  },
  "story-elephant-finds-chick": {
    grid: [8, 3], columns: 6, fps: 8, loop: false, stage: true,
    delays: { 0: 220, 7: 240, 15: 300, 23: 1100 },
    beats: [
      { name: "walk-in", firstFrame: 0, frameCount: 8 },
      { name: "discovery", firstFrame: 8, frameCount: 8 },
      { name: "hug", firstFrame: 16, frameCount: 8 },
    ],
  },
  "elephant-full-body-walk": {
    grid: [4, 2], fps: 9, loop: true,
  },
  "fox-paper-cut-tail-swish": {
    grid: [4, 2], fps: 8, loop: true, feet: true, footBand: 0.045, drawSize: 460,
    delays: { 0: 220, 7: 160 },
  },
  "rabbit-gouache-ear-perk": {
    grid: [4, 2], fps: 8, loop: false, feet: true, drawSize: 440, delays: { 0: 350, 7: 900 },
  },
  "turtle-pixel-shell-peek": {
    grid: [4, 2], fps: 8, loop: true, feet: true, footBand: 0.09, pixelArt: true,
    delays: { 0: 260, 3: 260, 7: 160 },
  },
};

const classic = {
  id: "littleloop-classic",
  version: 1,
  name: { "ar-EG": "ليتل لوب كلاسيك", en: "LittleLoop Classic" },
  author: "LittleLoop",
};

const elephant = { grid: [4, 2], feet: true };
const chick = { grid: [4, 2], feet: true, footBand: 0.1 };
const classicSheets = {
  "mascot.idle": { key: "elephant-idle-blink", fps: 8, playback: "loop", still: 0,
    order: [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 7] },
  "mascot.wave": { key: "elephant-wave", fps: 8, playback: "once", still: 0 },
  "timesup.sleep": { key: "elephant-yawn-sleep", fps: 8, playback: "once-hold", still: 11 },
  "celebrate.hop": { key: "chick-hop-celebrate", fps: 10, playback: "loop", still: 0 },
  "pin.wrong": { key: "elephant-oops", source: elephant, fps: 8, playback: "once", still: 0 },
  "pin.success": { key: "elephant-ear-flap", source: elephant, fps: 9, playback: "once", still: 0 },
  "album.open": { key: "chick-wing-flap", source: chick, fps: 10, playback: "once", still: 0 },
  "empty.state": { key: "elephant-look-around", source: elephant, fps: 5, playback: "loop", still: 0 },
  loading: { key: "chick-bob", source: chick, fps: 8, playback: "loop", still: 0, compact: true },
  offline: { key: "elephant-cloud", source: elephant, fps: 5, playback: "loop", still: 0 },
  "error.generic": { key: "elephant-shrug", source: elephant, fps: 7, playback: "once-hold", still: 7 },
  "pairing.waiting": { key: "chick-listening", source: chick, fps: 6, playback: "loop", still: 0 },
  "parent.done": { key: "mascots-nuzzle", source: { ...elephant, mintFeet: true },
    fps: 7, playback: "once", still: 4 },
  "confetti.burst": { key: "confetti-burst", fps: 12, playback: "once", still: 4, effect: true },
};

const rgba = (width, height) => ({ width, height, channels: 4 });
const span = (values) => Math.round(Math.max(...values) - Math.min(...values));
const middle = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

// Retain substantial connected silhouettes. The generated gutters and trunk
// holes contain stray near-opaque pixels even though the PNGs have an alpha channel.
function cleanAlpha(data, size) {
  const visited = new Uint8Array(size ** 2);
  const queue = new Int32Array(visited.length);
  const mask = new Uint8Array(visited.length);
  const blobs = [];

  function visit(pixel, tail) {
    if (visited[pixel] || data[pixel * 4 + 3] < 224) return tail;
    visited[pixel] = 1;
    queue[tail] = pixel;
    return tail + 1;
  }

  for (let pixel = 0; pixel < visited.length; pixel++) {
    let tail = visit(pixel, 0);
    if (!tail) continue;
    for (let head = 0; head < tail; head++) {
      const next = queue[head];
      const x = next % size;
      if (x > 0) tail = visit(next - 1, tail);
      if (x < size - 1) tail = visit(next + 1, tail);
      if (next >= size) tail = visit(next - size, tail);
      if (next < visited.length - size) tail = visit(next + size, tail);
    }
    if (tail >= 32) blobs.push(queue.slice(0, tail));
  }

  const largest = Math.max(0, ...blobs.map((blob) => blob.length));
  for (const blob of blobs) {
    if (blob.length < largest * 0.025) continue;
    for (const pixel of blob) mask[pixel] = 1;
  }
  for (let pixel = 0; pixel < mask.length; pixel++) {
    const alpha = pixel * 4 + 3;
    data[alpha] = mask[pixel] ? Math.min(255, (data[alpha] - 223) * 9) : 0;
  }
  return data;
}

function bounds(data, size, { mintOnly = false, minY = 0 } = {}) {
  let left = size;
  let right = -1;
  let top = size;
  let bottom = -1;
  for (let y = minY; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (data[i + 3] < 128) continue;
      if (mintOnly && (data[i + 1] - data[i] < 20 || data[i + 2] - data[i] < 10)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right === -1) throw new Error("No visible sprite in this cell");
  return {
    left, right, top, bottom,
    x: (left + right) / 2, width: right - left + 1, height: bottom - top + 1,
  };
}

function registration(data, size, sheet) {
  const box = bounds(data, size);
  if (!sheet.feet && !sheet.stage) return { box, anchor: box };
  const mintOnly = sheet.stage || sheet.mintFeet;
  const body = mintOnly ? bounds(data, size, { mintOnly }) : box;
  const minY = body.bottom - Math.floor(body.height * (sheet.footBand ?? 0.22));
  const anchor = bounds(data, size, { minY, mintOnly });
  return { box, anchor };
}

async function alignSheet(name, sheet) {
  const [inputColumns, inputRows] = sheet.grid;
  const source = path(`raw/${name}.png`);
  const input = await sharp(source).metadata();
  if (!input.hasAlpha || Math.abs(input.width / inputColumns - input.height / inputRows) > 1) {
    throw new Error(`${name} needs an alpha channel and a ${inputColumns}×${inputRows} square grid`);
  }

  // Correct fractional cell widths once for the entire source. All frames then
  // share the same resize factor, including frames with a changing silhouette.
  const nativeSize = Math.round(input.height / inputRows);
  const nativeWidth = nativeSize * inputColumns;
  const nativeHeight = nativeSize * inputRows;
  const kernel = sheet.pixelArt ? "nearest" : "lanczos3";
  const sourcePixels = await sharp(source)
    .resize(nativeWidth, nativeHeight, { fit: "fill", kernel }).ensureAlpha().raw().toBuffer();
  const frameCount = inputColumns * inputRows;
  const sourceFrames = await Promise.all(Array.from({ length: frameCount }, async (_, frame) => {
    const data = await sharp(sourcePixels, { raw: rgba(nativeWidth, nativeHeight) })
      .extract({
        left: (frame % inputColumns) * nativeSize, top: Math.floor(frame / inputColumns) * nativeSize,
        width: nativeSize, height: nativeSize,
      }).raw().toBuffer();
    cleanAlpha(data, nativeSize);
    return { data, ...registration(data, nativeSize, sheet) };
  }));

  const spriteSize = sheet.drawSize ?? (sheet.stage ? 420 : cellSize);
  const scale = spriteSize / nativeSize;
  const baseline = sheet.stage ? 424 : 442;
  const centre = cellSize / 2;
  const feetOffset = middle(sourceFrames.map(({ box, anchor }) => anchor.x - box.x)) * scale;
  const frameDrift = [];
  const frames = [];

  for (const [index, { data, anchor, box }] of sourceFrames.entries()) {
    // Keep the pair's blocking in screen space, with a short left-to-right
    // walk-in. Recentring the whole box would pan when the chick appears.
    const walkIn = sheet.stage ? -Math.max(0, 7 - index) * 8 : 0;
    const lift = sheet.lift?.[index] ?? 0;
    const targetX = centre + feetOffset;
    const targetY = baseline - lift;
    const dx = Math.round(sheet.stage ? (cellSize - spriteSize) / 2 + walkIn : targetX - anchor.x * scale);
    const dy = Math.round(targetY - (anchor.bottom + 1) * scale) + 1;
    const resized = await sharp(data, { raw: rgba(nativeSize, nativeSize) })
      .resize(spriteSize, spriteSize, { kernel }).raw().toBuffer();

    const frame = Buffer.alloc(cellSize ** 2 * 4);
    const left = Math.max(0, -dx);
    const right = Math.min(spriteSize, cellSize - dx);
    const top = Math.max(0, -dy);
    const bottom = Math.min(spriteSize, cellSize - dy);
    if (Math.round(box.left * scale) + dx < 0 || Math.ceil((box.right + 1) * scale) + dx > cellSize ||
        Math.round(box.top * scale) + dy < 0 || Math.ceil((box.bottom + 1) * scale) + dy > cellSize) {
      throw new Error(`${name} frame ${index + 1} falls outside the atlas cell after alignment, ` +
        `source box [${box.left}, ${box.top}, ${box.right}, ${box.bottom}] and offset [${dx}, ${dy}]`);
    }
    for (let y = top; y < bottom; y++) {
      resized.copy(frame, ((y + dy) * cellSize + left + dx) * 4,
        (y * spriteSize + left) * 4, (y * spriteSize + right) * 4);
    }

    const measured = registration(frame, cellSize, sheet).anchor;
    frameDrift.push({
      dx, dy,
      baselineError: Math.round(measured.bottom - targetY),
      centreError: sheet.stage ? null : Math.round(measured.x - targetX),
    });
    frames.push(frame);
  }

  const normalizedSpan = (pick) => span(sourceFrames.map((frame) => pick(frame) * cellSize / nativeSize));
  return {
    frames,
    drift: {
      sourceCellPixels: nativeSize,
      sourceBoxSpanPx: {
        centre: normalizedSpan(({ box }) => box.x), baseline: normalizedSpan(({ box }) => box.bottom),
        width: normalizedSpan(({ box }) => box.width), height: normalizedSpan(({ box }) => box.height),
      },
      sourceAnchorSpanPx: {
        centre: normalizedSpan(({ anchor }) => anchor.x), baseline: normalizedSpan(({ anchor }) => anchor.bottom),
      },
      maxBaselineErrorPx: Math.max(...frameDrift.map(({ baselineError }) => Math.abs(baselineError))),
      maxCentreErrorPx: sheet.stage ? null : Math.max(...frameDrift.map(({ centreError }) => Math.abs(centreError))),
      frames: frameDrift,
    },
  };
}

async function encodeAtlas(frames, columns, target, { lossless = false, compact = false } = {}) {
  const rows = Math.ceil(frames.length / columns);
  const atlas = Buffer.alloc(columns * rows * cellSize ** 2 * 4);
  for (const [index, frame] of frames.entries()) {
    for (let y = 0; y < cellSize; y++) {
      const row = Math.floor(index / columns) * cellSize + y;
      const column = (index % columns) * cellSize;
      frame.copy(atlas, (row * columns * cellSize + column) * 4, y * cellSize * 4, (y + 1) * cellSize * 4);
    }
  }
  const encoder = sharp(atlas, { raw: rgba(columns * cellSize, rows * cellSize) });
  if (lossless) {
    const encoded = await encoder.clone().webp({ lossless: true, effort: 6 }).toBuffer();
    if (encoded.length <= target) return encoded;
  }
  const qualities = compact ? [55, 48, 40] : [88, 78, 68];
  let encoded;
  for (const quality of qualities) {
    encoded = await encoder.clone().webp({ quality, alphaQuality: compact ? 60 : 100, effort: 6, preset: "drawing" })
      .toBuffer();
    if (encoded.length <= target) break;
  }
  return encoded;
}

async function writePreview(file, frames, { loop, frameDurationsMs, size = previewSize, pixelArt = false }) {
  const thumbnails = await Promise.all(frames.map((frame) => sharp(frame, { raw: rgba(cellSize, cellSize) })
    .resize(size, size, { kernel: pixelArt ? "nearest" : "lanczos3" }).raw().toBuffer()));
  await sharp(Buffer.concat(thumbnails), { raw: { ...rgba(size, size * frames.length), pageHeight: size } })
    .webp({ quality: 86, lossless: pixelArt, loop: loop ? 0 : 1, delay: frameDurationsMs })
    .toFile(file);
}

async function buildSpike(name, sheet) {
  const { frames, drift } = await alignSheet(name, sheet);
  const frameCount = frames.length;
  const columns = sheet.columns ?? sheet.grid[0];
  const rows = Math.ceil(frameCount / columns);
  const atlasName = `${name}.webp`;
  const encoded = await encodeAtlas(frames, columns, maxAtlasBytes, { lossless: sheet.pixelArt });
  if (encoded.length > maxAtlasBytes) console.warn(`${name} exceeds the ${maxAtlasBytes} byte target`);
  const frameDurationsMs = frames.map((_, index) => sheet.delays?.[index] ?? Math.round(1000 / sheet.fps));
  const metadata = {
    image: atlasName, frameCount, cellWidth: cellSize, cellHeight: cellSize, columns, rows,
    fps: sheet.fps, loop: sheet.loop, holdLastFrame: !sheet.loop, frameDurationsMs,
    ...(sheet.beats ? { beats: sheet.beats } : {}),
    drift,
  };
  await Promise.all([
    writeFile(path(`atlas/${atlasName}`), encoded),
    writeFile(path(`atlas/${name}.json`), `${JSON.stringify(metadata, null, 2)}\n`),
    writePreview(path(`preview/${name}.webp`), frames, { ...sheet, frameDurationsMs }),
  ]);
  const { frames: measurements, ...summary } = drift;
  return { name, frameCount, bytes: encoded.length, ...summary };
}

async function buildPack() {
  const packDir = path(`packs/${classic.id}`);
  const previewDir = path(`preview/${classic.id}`);
  const manifest = { format: "littleloop.spritepack/1", ...classic, animations: {}, slots: {} };
  const entries = Object.entries(classicSheets);
  if (entries.length > 32) throw new Error("Packs allow up to 32 animations");
  await Promise.all([packDir, previewDir].map((directory) => mkdir(directory, { recursive: true })));

  for (const [slot, config] of entries) {
    const { key, fps, playback, still, effect, compact } = config;
    const aligned = effect ? await confettiFrames(sharp, cellSize) : await alignSheet(key, config.source ?? sheets[key]);
    const frames = config.order?.map((index) => aligned.frames[index]) ?? aligned.frames;
    const columns = 4;
    if (frames.length > 64 || cellSize > 1024 || Math.max(columns, Math.ceil(frames.length / columns)) * cellSize > 4096) {
      throw new Error(`${key} exceeds the pack frame, cell or atlas limit`);
    }
    const atlas = `${key}.webp`;
    const target = compact ? 60_000 : 300_000;
    const encoded = await encodeAtlas(frames, columns, target, { lossless: effect, compact });
    if (encoded.length > target) console.warn(`${key} exceeds the ${target} byte atlas target`);
    manifest.animations[key] = {
      atlas, cell: { w: cellSize, h: cellSize }, columns, frames: frames.length, fps, playback,
      anchor: { x: 0.5, y: 1 }, still,
    };
    manifest.slots[slot] = key;
    await Promise.all([
      writeFile(join(packDir, atlas), encoded),
      writePreview(join(previewDir, atlas), frames, {
        loop: playback === "loop",
        frameDurationsMs: frames.map((_, index) => Math.round((index + 1) * 1000 / fps) - Math.round(index * 1000 / fps)),
        size: compact ? 96 : previewSize,
      }),
    ]);
    const { maxCentreErrorPx, maxBaselineErrorPx } = aligned.drift;
    console.log(JSON.stringify({ slot, frames: frames.length, fps, playback, maxCentreErrorPx, maxBaselineErrorPx,
      bytes: encoded.length }));
  }

  await writeFile(join(packDir, "pack.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  // Write a fresh archive so a removed or renamed atlas cannot survive a rebuild.
  const scratch = await mkdtemp(join(path("packs"), ".pack-"));
  try {
    const archive = join(scratch, "pack.zip");
    await run("zip", ["-q", "-X", "-D", archive, "pack.json",
      ...Object.values(manifest.animations).map(({ atlas }) => atlas)], { cwd: packDir });
    const { size } = await stat(archive);
    if (size > 20 * 1024 * 1024) throw new Error("Pack archive exceeds 20 MiB");
    await rename(archive, path(`packs/${classic.id}-v${classic.version}.zip`));
    console.log(`${classic.id}-v${classic.version}.zip: ${size} bytes`);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

const requested = process.argv.slice(2);
if (requested.length === 0) {
  await buildPack();
} else {
  const names = requested[0] === "--spike" && requested.length === 1 ? Object.keys(sheets) : requested;
  for (const name of names) {
    if (!Object.hasOwn(sheets, name)) throw new Error(`Unknown spike sheet "${name}"`);
  }
  await Promise.all(["atlas", "preview"].map((directory) => mkdir(path(directory), { recursive: true })));
  for (const name of names) console.log(JSON.stringify(await buildSpike(name, sheets[name])));
}

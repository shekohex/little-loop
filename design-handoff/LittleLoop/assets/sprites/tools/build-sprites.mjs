import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// Reuse the workspace's image encoder without adding an app dependency.
const require = createRequire(new URL("../../../../../apps/media-processor/package.json", import.meta.url));
const sharp = require("sharp");
const path = (file) => fileURLToPath(new URL(`../${file}`, import.meta.url));
const cellSize = 512;
const previewSize = 320;
const maxAtlasBytes = 400_000;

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
  const body = sheet.stage ? bounds(data, size, { mintOnly: true }) : box;
  const minY = body.bottom - Math.floor(body.height * (sheet.footBand ?? 0.22));
  const anchor = bounds(data, size, { minY, mintOnly: sheet.stage });
  return { box, anchor };
}

async function build(name, sheet) {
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

  const columns = sheet.columns ?? inputColumns;
  const rows = Math.ceil(frameCount / columns);
  const atlas = Buffer.alloc(columns * rows * cellSize ** 2 * 4);
  const preview = Buffer.alloc(frameCount * previewSize ** 2 * 4);
  const spriteSize = sheet.drawSize ?? (sheet.stage ? 420 : cellSize);
  const scale = spriteSize / nativeSize;
  const baseline = sheet.stage ? 424 : 442;
  const centre = cellSize / 2;
  const feetOffset = middle(sourceFrames.map(({ box, anchor }) => anchor.x - box.x)) * scale;
  const frameDrift = [];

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
    for (let y = 0; y < cellSize; y++) {
      const row = Math.floor(index / columns) * cellSize + y;
      const column = (index % columns) * cellSize;
      frame.copy(atlas, (row * columns * cellSize + column) * 4, y * cellSize * 4, (y + 1) * cellSize * 4);
    }

    const thumbnail = await sharp(frame, { raw: rgba(cellSize, cellSize) })
      .resize(previewSize, previewSize, { kernel }).raw().toBuffer();
    thumbnail.copy(preview, index * previewSize ** 2 * 4);
  }

  const atlasName = `${name}.webp`;
  const encoder = sharp(atlas, { raw: rgba(columns * cellSize, rows * cellSize) });
  let encoded = sheet.pixelArt ? await encoder.clone().webp({ lossless: true, effort: 6 }).toBuffer() : null;
  for (const quality of [88, 78, 68]) {
    if (encoded?.length <= maxAtlasBytes) break;
    encoded = await encoder.clone().webp({ quality, effort: 6, preset: "drawing" }).toBuffer();
  }
  if (encoded.length > maxAtlasBytes) console.warn(`${name} exceeds the ${maxAtlasBytes} byte target`);

  const frameDurationsMs = sourceFrames.map((_, index) => sheet.delays?.[index] ?? Math.round(1000 / sheet.fps));
  const normalizedSpan = (pick) => span(sourceFrames.map((frame) => pick(frame) * cellSize / nativeSize));
  const metadata = {
    image: atlasName, frameCount, cellWidth: cellSize, cellHeight: cellSize, columns, rows,
    fps: sheet.fps, loop: sheet.loop, holdLastFrame: !sheet.loop, frameDurationsMs,
    ...(sheet.beats ? { beats: sheet.beats } : {}),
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

  await Promise.all([
    writeFile(path(`atlas/${atlasName}`), encoded),
    writeFile(path(`atlas/${name}.json`), `${JSON.stringify(metadata, null, 2)}\n`),
    sharp(preview, { raw: { ...rgba(previewSize, previewSize * frameCount), pageHeight: previewSize } })
      .webp({ quality: 86, lossless: sheet.pixelArt ?? false, loop: sheet.loop ? 0 : 1, delay: frameDurationsMs })
      .toFile(path(`preview/${name}.webp`)),
  ]);
  const { frames, ...drift } = metadata.drift;
  return { name, frameCount, bytes: encoded.length, ...drift };
}

const requested = process.argv.slice(2);
const names = requested.length ? requested : Object.keys(sheets);
for (const name of names) {
  if (!Object.hasOwn(sheets, name)) throw new Error(`Unknown sheet "${name}"`);
}
await Promise.all(["atlas", "preview"].map((directory) => mkdir(path(directory), { recursive: true })));
for (const name of names) {
  console.log(JSON.stringify(await build(name, sheets[name])));
}

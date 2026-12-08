/**
 * Just enough of ZIP for a sprite pack from a stranger: a flat archive of a few
 * stored or deflated files. Everything else is refused, and no entry may grow
 * past the size it declares.
 */
import { inflateRawSync } from "node:zlib";

export class ZipRefused extends Error {
  readonly reason: "not-a-zip" | "too-many-files" | "expands-too-much" | "unsafe-path";

  constructor(reason: ZipRefused["reason"], detail: string) {
    super(detail);
    this.reason = reason;
  }
}

export interface ZipLimits {
  readonly entries: number;
  readonly fileBytes: number;
  readonly totalBytes: number;
}

interface Entry {
  readonly name: string;
  readonly method: number;
  readonly packed: number;
  readonly size: number;
  readonly offset: number;
}

const endOfDirectory = 0x06054b50;
const directoryEntry = 0x02014b50;
const localEntry = 0x04034b50;

const broken = (detail: string) => new ZipRefused("not-a-zip", detail);

const directory = (zip: Buffer, limits: ZipLimits) => {
  // The end record is last, followed only by a comment of at most 64 KiB.
  let end = -1;
  for (let at = zip.length - 22; at >= Math.max(0, zip.length - 22 - 0xffff); at -= 1) {
    if (zip.readUInt32LE(at) === endOfDirectory) {
      end = at;
      break;
    }
  }
  if (end < 0) throw broken("no end record");
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  if (zip.readUInt16LE(end + 4) !== 0 || count === 0xffff || at === 0xffffffff) {
    throw broken("split or ZIP64 archives are not accepted");
  }
  if (count > limits.entries) throw new ZipRefused("too-many-files", `${count} files`);

  const entries: Entry[] = [];
  let total = 0;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== directoryEntry) {
      throw broken("damaged directory");
    }
    const flags = zip.readUInt16LE(at + 8);
    const method = zip.readUInt16LE(at + 10);
    const packed = zip.readUInt32LE(at + 20);
    const size = zip.readUInt32LE(at + 24);
    const nameLength = zip.readUInt16LE(at + 28);
    const skip = zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    const mode = zip.readUInt32LE(at + 38) >>> 16;
    const offset = zip.readUInt32LE(at + 42);
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength);
    at += 46 + nameLength + skip;

    if (flags & 1) throw broken("encrypted");
    // Nothing may point anywhere but at a file beside `pack.json`.
    if (/[/\\\0]/.test(name) || name === "." || name === "..") {
      throw new ZipRefused("unsafe-path", name.slice(0, 120));
    }
    // A symbolic link.
    if ((mode & 0o170000) === 0o120000) throw new ZipRefused("unsafe-path", name.slice(0, 120));
    if (method !== 0 && method !== 8) throw broken(`unknown compression ${method}`);
    if (size > limits.fileBytes) {
      throw new ZipRefused("expands-too-much", `${name.slice(0, 120)}: ${size} bytes`);
    }
    total += size;
    if (total > limits.totalBytes) {
      throw new ZipRefused("expands-too-much", `more than ${limits.totalBytes} bytes unpacked`);
    }
    if (entries.some((other) => other.name === name)) throw broken("a name used twice");
    entries.push({ name, method, packed, size, offset });
  }
  return entries;
};

const read = (zip: Buffer, entry: Entry) => {
  const { offset, packed, size, method, name } = entry;
  if (offset + 30 > zip.length || zip.readUInt32LE(offset) !== localEntry) {
    throw broken("damaged entry");
  }
  const start = offset + 30 + zip.readUInt16LE(offset + 26) + zip.readUInt16LE(offset + 28);
  if (start + packed > zip.length) throw broken("cut short");
  const data = zip.subarray(start, start + packed);
  let content: Buffer;
  try {
    content = method === 0 ? data : inflateRawSync(data, { maxOutputLength: Math.max(1, size) });
  } catch (error) {
    // Growing past what the directory declared is how a zip bomb lies.
    if ((error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") {
      throw new ZipRefused("expands-too-much", `${name.slice(0, 120)} lies about its size`);
    }
    throw broken("damaged data");
  }
  if (content.length !== size) {
    throw new ZipRefused("expands-too-much", `${name.slice(0, 120)} lies about its size`);
  }
  return content;
};

export const unzip = (zip: Buffer, limits: ZipLimits) =>
  new Map(directory(zip, limits).map((entry) => [entry.name, read(zip, entry)]));

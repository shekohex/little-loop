/**
 * Telling that a file is already in the library: its size and a SHA-256 over the
 * first, middle and last MiB, which is cheap even for a multi-GB video.
 */
import { CryptoDigestAlgorithm, digest } from "expo-crypto";
import type { Backend } from "../backend/types.ts";
import type { PickedFile } from "./source";

const sliceBytes = 1024 * 1024;

const slices = (size: number): ReadonlyArray<readonly [number, number]> => {
  if (size <= 3 * sliceBytes) return [[0, size]];
  const middle = Math.floor((size - sliceBytes) / 2);
  return [
    [0, sliceBytes],
    [middle, middle + sliceBytes],
    [size - sliceBytes, size],
  ];
};

const hash = async (file: PickedFile) => {
  const parts: Uint8Array[] = [];
  for (const [start, end] of slices(file.size)) {
    const part = await file.read(start, end);
    parts.push(part instanceof Uint8Array ? part : new Uint8Array(await part.arrayBuffer()));
  }
  const all = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  const sum = new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, all));
  return Array.from(sum, (byte) => byte.toString(16).padStart(2, "0")).join("");
};

/**
 * `null` when it cannot be worked out (a browser offers no hashing to a page
 * served over plain HTTP): the video is then added without being compared.
 */
export const fingerprintOf = (file: PickedFile) =>
  hash(file).then(
    (sum) => `v1-${file.size}-${sum}`,
    () => null,
  );

/** A backend that cannot answer (out of reach, or older than this) stops nothing. */
export const alreadyThere = (backend: Backend, householdId: string, fingerprint: string) =>
  backend.library.known(householdId, [fingerprint]).then(
    (known) => known.includes(fingerprint),
    () => false,
  );

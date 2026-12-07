import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { getRandomBytes } from "expo-crypto";

/**
 * Native: PBKDF2-SHA256 in JavaScript, with fewer rounds than web because
 * Hermes is far slower and the record is already sealed in the keystore.
 */
export const iterations = 100_000;

export const randomSalt = () => getRandomBytes(16);

export const derive = (pin: string, salt: Uint8Array, rounds: number) =>
  pbkdf2Async(sha256, pin, salt, { c: rounds, dkLen: 32 });

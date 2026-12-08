import { requireNativeModule } from "expo";
import { getRandomBytes } from "expo-crypto";

/**
 * Android: PBKDF2-SHA256 from the platform (`modules/pin-derive`). In Hermes the
 * same rounds took ten seconds. Fewer rounds than web: the record is already
 * sealed in the keystore.
 */
export const iterations = 100_000;

const native = requireNativeModule<{
  derive(pin: string, salt: Uint8Array, rounds: number): Promise<Uint8Array>;
}>("PinDerive");

export const randomSalt = () => getRandomBytes(16);

export const derive = (pin: string, salt: Uint8Array, rounds: number) =>
  native.derive(pin, salt, rounds);

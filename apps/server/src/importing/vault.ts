/**
 * Secrets at rest: AES-256-GCM with a key derived from one Alchemy generates
 * and keeps outside the data volume. The setting's name is bound in, so one
 * stored value cannot be passed off as another.
 */
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

const encoder = new TextEncoder();

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) =>
  Uint8Array.from(atob(text), (character) => character.charCodeAt(0));

const deriveKey = async (secret: string) =>
  crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(),
      info: encoder.encode("littleloop importer settings v1"),
    },
    await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]),
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );

export const makeVault = (secret: Effect.Effect<Redacted.Redacted<string>>) => {
  const key = Effect.flatMap(secret, (value) =>
    Effect.promise(() => deriveKey(Redacted.value(value))),
  );

  const seal = (name: string, value: string) =>
    Effect.flatMap(key, (derived) =>
      Effect.promise(async () => {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const sealed = await crypto.subtle.encrypt(
          { name: "AES-GCM", iv, additionalData: encoder.encode(name) },
          derived,
          encoder.encode(value),
        );
        return `v1:${base64(iv)}:${base64(new Uint8Array(sealed))}`;
      }),
    );

  /** `null` if it was not sealed with this server's key. */
  const open = (name: string, stored: string) =>
    Effect.flatMap(key, (derived) =>
      Effect.promise(async () => {
        const [version, iv, sealed] = stored.split(":");
        if (version !== "v1" || !iv || !sealed) return null;
        try {
          const bytes = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: fromBase64(iv), additionalData: encoder.encode(name) },
            derived,
            fromBase64(sealed),
          );
          return new TextDecoder().decode(bytes);
        } catch {
          return null;
        }
      }),
    );

  return { seal, open };
};

export type Vault = ReturnType<typeof makeVault>;

/** Web: PBKDF2-SHA256 from the browser, which needs HTTPS or localhost. */
export const iterations = 600_000;

export const randomSalt = () => crypto.getRandomValues(new Uint8Array(16));

export const derive = async (pin: string, salt: Uint8Array, rounds: number) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new Uint8Array(salt), iterations: rounds },
    key,
    256,
  );
  return new Uint8Array(bits);
};

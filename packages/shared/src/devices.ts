/** Dependency-free, like `locale.ts`, so the client can use the values. */

export const devicePlatforms = ["android", "iphone", "ipad", "web"] as const;
export type DevicePlatform = (typeof devicePlatforms)[number];

/**
 * - `paired`: a child's device, given access with a code. No adult is signed in.
 * - `own`: a parent's own device in child mode. It lasts as long as the
 *   parent's sign-in on that device does.
 */
export const deviceKinds = ["paired", "own"] as const;

export const deviceNameMaxLength = 40;

export const pairingCodeDigits = 8;
export const pairingCodeSeconds = 5 * 60;

/** The start of every device credential, so it is never mistaken for another. */
export const deviceTokenPrefix = "lld_";

/**
 * The free tier, per household (docs/product-vision.md, "What the unlock pays
 * for"). Nothing here is read in the full build, whose entitlement is always
 * unlocked (`entitlement.full.ts`).
 *
 * - 1 child profile;
 * - 1 playback device: a paired child device (the parent's own phone in child
 *   mode is the free default, and the controlling phone never counts);
 * - 1 album of the parent's own (the three starter collections are part of the
 *   app, not something the parent made, and do not count);
 * - 10 stored videos at a time, drafts included. Deleting one frees its slot.
 *
 * PIN, time limits, adding videos within the cap and offline playback stay free.
 */
import { ApiError } from "../backend/errors.ts";

export const freeLimits = { children: 1, albums: 1, videos: 10, devices: 1 } as const;

export type LimitKind = keyof typeof freeLimits;

/** The collections every household starts with. They are not the parent's albums. */
export const starterAlbumKeys: ReadonlyArray<string> = ["animals", "numbers", "songs"];

export const limitKinds: ReadonlyArray<LimitKind> = ["children", "albums", "videos", "devices"];

export const limitReason = (kind: LimitKind) => `limit-${kind}`;

/** Which limit a refusal is about, or `null` when it is any other refusal. */
export const limitOf = (error: unknown): LimitKind | null => {
  if (!(error instanceof ApiError) || error.status !== 402) return null;
  return limitKinds.find((kind) => limitReason(kind) === error.refusal.reason) ?? null;
};

const listeners = new Set<(kind: LimitKind) => void>();

/** The app shows the parent the unlock screen when any part of it hits a limit. */
export const onLimitReached = (listener: (kind: LimitKind) => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/**
 * The refusal to throw when a household is at its limit. It also tells the app,
 * which opens the unlock screen on the parent side, so a screen that merely
 * shows a failure does not have to know about the unlock.
 */
export const overLimit = (kind: LimitKind): ApiError => {
  for (const listener of listeners) listener(kind);
  return new ApiError(402, { reason: limitReason(kind) });
};

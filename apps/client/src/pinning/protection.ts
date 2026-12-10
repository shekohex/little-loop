/**
 * Whether the system's own way out of a pinned app stops at the screen lock. No
 * app can take that way out; Android can only be set to ask for the PIN there.
 */
export interface Protection {
  readonly screenLock: boolean;
  /** "Ask for PIN before unpinning". Unknown when Android does not say. */
  readonly lockOnUnpin: "on" | "off" | "unknown";
}

/** Confirmed, both halves. Anything less is worth telling the grown-up. */
export const isProtected = ({ screenLock, lockOnUnpin }: Protection) =>
  screenLock && lockOnUnpin === "on";

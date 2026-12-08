/**
 * Sprite packs and the household's motion settings. Dependency-free, like
 * `locale.ts`, so the client can use the values.
 */

export const spritePackFormat = "littleloop.spritepack/1";

/** The places in the app a pack can draw. */
export const spriteSlots = [
  "mascot.idle",
  "mascot.wave",
  "timesup.sleep",
  "celebrate.hop",
  "pin.wrong",
  "pin.success",
  "album.open",
  "empty.state",
  "loading",
  "offline",
  "error.generic",
  "pairing.waiting",
  "parent.done",
  "confetti.burst",
] as const;
export type SpriteSlot = (typeof spriteSlots)[number];

export const spritePlaybacks = ["loop", "once", "once-hold"] as const;
export type SpritePlayback = (typeof spritePlaybacks)[number];

export const spriteLimits = {
  packBytes: 20 * 1024 * 1024,
  animations: 32,
  atlasSide: 4096,
  frames: 64,
  cellSide: 1024,
  fps: 60,
} as const;

/** One animation: a grid of equal cells, read left to right, then down. */
export interface SpriteAnimation {
  readonly cell: { readonly w: number; readonly h: number };
  readonly columns: number;
  readonly frames: number;
  readonly fps: number;
  readonly playback: SpritePlayback;
  /** The point that stays put, usually the feet, as fractions of the cell. */
  readonly anchor: { readonly x: number; readonly y: number };
  /** The frame to show when motion is off. */
  readonly still: number;
}

/** What a slot shows: `GET /api/sprites/manifest`. */
export interface SpriteSlotEntry {
  readonly pack: string;
  readonly version: number;
  readonly animation: SpriteAnimation;
  /** Its address on this server. The name is the content's hash. */
  readonly atlas: string;
  readonly bytes: number;
}

export interface SpriteManifest {
  readonly revision: string;
  readonly slots: Partial<Record<SpriteSlot, SpriteSlotEntry>>;
}

/** Why a zip was not accepted. */
export const spriteRefusals = [
  "too-large",
  "not-a-zip",
  "too-many-files",
  "expands-too-much",
  "unsafe-path",
  "unexpected-file",
  "missing-manifest",
  "bad-manifest",
  "bad-image",
  "image-too-large",
  "size-mismatch",
  "version-exists",
  /** The media processor did not finish it. */
  "processor",
] as const;
export type SpriteRefusal = (typeof spriteRefusals)[number];

/** How lively a household's devices are. */
export interface MotionSettings {
  /** The master switch: fades and still pictures only. */
  readonly calm: boolean;
  readonly mascot: boolean;
  readonly celebrations: boolean;
  readonly haptics: boolean;
  readonly transitions: boolean;
}

export const defaultMotion: MotionSettings = {
  calm: false,
  mascot: true,
  celebrations: true,
  haptics: true,
  transitions: true,
};

import type { SpriteManifest } from "@littleloop/shared/sprites";
import type { MediaApi } from "../backend/types.ts";

/** The server's last answer, and where each atlas now is on this device. */
export interface KeptSprites {
  readonly manifest: SpriteManifest;
  /** By the atlas's address on the server. One that is missing did not arrive. */
  readonly atlases: ReadonlyMap<string, string>;
}

export interface SpriteCache {
  /** What was kept last time, for opening without a connection. */
  readonly load: () => Promise<KeptSprites | null>;
  /** Fetches the atlases that are not here yet and drops the ones not named. */
  readonly keep: (manifest: SpriteManifest, media: MediaApi) => Promise<KeptSprites>;
  readonly clear: () => Promise<void>;
}

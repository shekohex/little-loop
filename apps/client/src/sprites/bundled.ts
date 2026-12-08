/**
 * The pack that ships inside the app. It draws every slot until the server's
 * choice has arrived, and any slot the server leaves empty.
 */
import { type SpriteAnimation, type SpriteSlot, spriteSlots } from "@littleloop/shared/sprites";
import pack from "../../assets/sprites/littleloop-classic/pack.json";

type Bundle = (key: string) => number;

const atlases = (
  require as unknown as {
    context: (directory: string, recursive: boolean, filter: RegExp) => Bundle;
  }
).context("../../assets/sprites/littleloop-classic", false, /\.webp$/);

export interface Sheet {
  /** Changes when the picture does. */
  readonly key: string;
  readonly animation: SpriteAnimation;
  readonly source: number | { readonly uri: string };
}

const animations = pack.animations as Record<string, SpriteAnimation & { readonly atlas: string }>;
const slots = pack.slots as Record<SpriteSlot, string>;

export const bundledSheets = Object.fromEntries(
  spriteSlots.map((slot) => {
    const { atlas, ...animation } = animations[slots[slot]] as (typeof animations)[string];
    return [slot, { key: `bundled:${atlas}`, animation, source: atlases(`./${atlas}`) }];
  }),
) as Record<SpriteSlot, Sheet>;

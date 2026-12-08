/**
 * The picture on a state screen. The states a sprite pack has a slot for move;
 * the others are still artwork.
 */
import type { SpriteSlot } from "@littleloop/shared/sprites";
import { Image } from "expo-image";
import { art } from "../media/artwork.ts";
import { Sprite } from "../sprites/Sprite.tsx";

const slots: Partial<Record<string, SpriteSlot>> = {
  "empty-library": "empty.state",
  "empty-child-mode": "empty.state",
  "generic-error": "error.generic",
  "video-unavailable": "error.generic",
  "import-failed": "error.generic",
  offline: "offline",
  "sleeping-elephant": "timesup.sleep",
  "feed-end": "mascot.wave",
  "video-processing": "loading",
};

export function Picture({ name, size }: { name: string; size: number }) {
  const slot = slots[name];
  if (slot) {
    // Falling asleep takes its time.
    return <Sprite slot={slot} size={size} speed={slot === "timesup.sleep" ? 0.5 : 1} />;
  }
  return (
    <Image
      source={art(name)}
      style={{ width: size, height: size * 0.9 }}
      contentFit="contain"
      alt=""
    />
  );
}

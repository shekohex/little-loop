/**
 * What happens when a video ends, on the device that plays: on to the next one,
 * or the same one again. Kept like the viewing limit: the device's own, or one
 * child's when a household has several.
 */
import { deviceStore } from "../device/store";

export type VideoEnd = "next" | "again";

export const videoEndChoices: ReadonlyArray<VideoEnd> = ["next", "again"];

const videoEndKey = (childId?: string | null) =>
  childId ? `littleloop.videoEnd.${childId}` : "littleloop.videoEnd";

const stored = (childId?: string | null) => deviceStore.get(videoEndKey(childId)).catch(() => null);

/** A child with no choice of their own follows the one made before there were several. */
export const readVideoEnd = async (childId?: string | null): Promise<VideoEnd> => {
  const value = (await stored(childId)) ?? (childId ? await stored() : null);
  return value === "again" ? "again" : "next";
};

export const writeVideoEnd = async (value: VideoEnd, childId?: string | null) => {
  await deviceStore.set(videoEndKey(childId), value);
  return value;
};

export const dropVideoEnd = (childId: string) =>
  deviceStore.remove(videoEndKey(childId)).catch(() => {});

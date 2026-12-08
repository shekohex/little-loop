/**
 * A link shared to the app, kept on the device until a parent has entered the
 * PIN. Nothing about it reaches the server before the parent asks for it.
 */
import { findLink } from "@littleloop/shared/importing";
import { deviceStore } from "../device/store";

const key = "littleloop_shared_link";
/** A link nobody picked up is forgotten, not offered days later. */
const keptMs = 15 * 60_000;

export const stagedLink = {
  keep: async (text: string) => {
    const url = findLink(text);
    if (url) await deviceStore.set(key, JSON.stringify({ url, at: Date.now() }));
    else await deviceStore.remove(key);
    return url;
  },
  read: async () => {
    const value = await deviceStore.get(key);
    if (!value) return null;
    const { url, at } = JSON.parse(value) as { url: string; at: number };
    if (Date.now() - at < keptMs) return url;
    await deviceStore.remove(key);
    return null;
  },
  drop: () => deviceStore.remove(key),
};

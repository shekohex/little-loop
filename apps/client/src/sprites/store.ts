/** Which sheet each slot draws right now. */
import { type SpriteManifest, type SpriteSlot, spriteSlots } from "@littleloop/shared/sprites";
import { useSyncExternalStore } from "react";
import { request } from "../api/request";
import { bundledSheets, type Sheet } from "./bundled.ts";
import { spriteCache } from "./cache";
import type { KeptSprites } from "./types.ts";

/** A child's browser sends its device cookie only under `/api/child`. */
export type SpriteBase = "/api/sprites" | "/api/child/sprites";

let sheets: Record<SpriteSlot, Sheet> = bundledSheets;
let shown: KeptSprites | null = null;
/** Raised by `forgetSprites`, so a fetch still running changes nothing. */
let generation = 0;
const listeners = new Set<() => void>();

const show = (kept: KeptSprites | null) => {
  shown = kept;
  const next = { ...bundledSheets };
  let changed = false;
  for (const slot of spriteSlots) {
    const entry = kept?.manifest.slots[slot];
    const uri = entry && kept?.atlases.get(entry.atlas);
    if (entry && uri) {
      const key = `${entry.atlas}:${JSON.stringify(entry.animation)}`;
      next[slot] = { key, animation: entry.animation, source: { uri } };
    }
    if (next[slot].key === sheets[slot].key) next[slot] = sheets[slot];
    else changed = true;
  }
  if (!changed) return;
  sheets = next;
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useSheet = (slot: SpriteSlot) =>
  useSyncExternalStore(
    subscribe,
    () => sheets[slot],
    () => bundledSheets[slot],
  );

const complete = (kept: KeptSprites) =>
  Object.values(kept.manifest.slots).every((entry) => kept.atlases.has(entry.atlas));

let reading: Promise<void> | null = null;

const read = async () => {
  if (shown) return;
  const mine = generation;
  const kept = await spriteCache.load();
  if (mine === generation && !shown && kept) show(kept);
};

/** Shows what was kept last time, which needs no connection. */
export const showKeptSprites = () => {
  reading ??= read()
    // Unreadable: the bundled pack stands in until the server is asked.
    .catch(() => {})
    .finally(() => {
      reading = null;
    });
  return reading;
};

let working: Promise<void> | null = null;

const update = async (base: SpriteBase) => {
  const mine = generation;
  await showKeptSprites();
  const response = await request(`${base}/manifest`);
  if (!response.ok) return;
  const manifest = (await response.json()) as SpriteManifest;
  if (mine !== generation) return;
  if (shown && shown.manifest.revision === manifest.revision && complete(shown)) return;
  const kept = await spriteCache.keep(manifest);
  if (mine === generation) show(kept);
  else await spriteCache.clear();
};

/** Shows what was kept, then asks the server what is on now. */
export const refreshSprites = (base: SpriteBase) => {
  working ??= update(base)
    // Offline: what is already here keeps being drawn.
    .catch(() => {})
    .finally(() => {
      working = null;
    });
  return working;
};

export const forgetSprites = async () => {
  generation += 1;
  show(null);
  await spriteCache.clear();
};

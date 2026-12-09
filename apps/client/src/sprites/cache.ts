/**
 * Web: the manifest in browser storage and the atlases in the Cache API, so a
 * page that loses its connection still has every picture.
 */
import type { SpriteManifest } from "@littleloop/shared/sprites";
import type { MediaApi } from "../backend/types.ts";
import type { KeptSprites, SpriteCache } from "./types.ts";

const name = "littleloop-sprites";
const manifestKey = "littleloop.sprites";
const urls = new Map<string, string>();

/** Only secure pages have one; elsewhere the browser's HTTP cache does the work. */
const store = async () => (globalThis.caches ? await globalThis.caches.open(name) : null);

const local = async (cache: Cache, path: string, media: MediaApi | null) => {
  const known = urls.get(path);
  if (known) return known;
  let response = await cache.match(path);
  if (!response && media) {
    const fetched = await media.fetch(path);
    if (!fetched.ok) return null;
    await cache.put(path, fetched.clone());
    response = fetched;
  }
  if (!response) return null;
  const url = URL.createObjectURL(await response.blob());
  urls.set(path, url);
  return url;
};

const gather = async (manifest: SpriteManifest, media: MediaApi | null): Promise<KeptSprites> => {
  const cache = await store();
  const paths = new Set(Object.values(manifest.slots).map((entry) => entry.atlas));
  const atlases = new Map<string, string>();
  for (const path of paths) {
    if (!cache) {
      atlases.set(path, path);
      continue;
    }
    const url = await local(cache, path, media).catch(() => null);
    if (url) atlases.set(path, url);
  }
  return { manifest, atlases };
};

export const spriteCache: SpriteCache = {
  load: async () => {
    const stored = globalThis.localStorage.getItem(manifestKey);
    return stored ? gather(JSON.parse(stored) as SpriteManifest, null) : null;
  },
  keep: async (manifest, media) => {
    const kept = await gather(manifest, media);
    globalThis.localStorage.setItem(manifestKey, JSON.stringify(manifest));
    const cache = await store();
    for (const entry of (await cache?.keys()) ?? []) {
      if (!kept.atlases.has(new URL(entry.url).pathname)) await cache?.delete(entry);
    }
    return kept;
  },
  clear: async () => {
    globalThis.localStorage.removeItem(manifestKey);
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
    await globalThis.caches?.delete(name);
  },
};

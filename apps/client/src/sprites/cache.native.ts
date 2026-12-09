/**
 * Android: atlases are kept in the app's private files, downloaded the way
 * videos are: under another name, checked for length, then renamed.
 */
import type { SpriteManifest } from "@littleloop/shared/sprites";
import { Directory, File, Paths } from "expo-file-system";
import type { MediaApi } from "../backend/types.ts";
import type { KeptSprites, SpriteCache } from "./types.ts";

const root = () => new Directory(Paths.document, "sprites");
const manifestName = "manifest.json";

/** The name is the content's hash. Anything else is not written. */
const fileName = (path: string) => /\/([0-9a-f]{64}\.webp)$/.exec(path)?.[1] ?? null;

const remove = (entry: File | Directory) => {
  try {
    if (entry.exists) entry.delete();
  } catch {
    // Swept again next time.
  }
};

const fetchAtlas = async (media: MediaApi, path: string, bytes: number, target: File) => {
  const part = new File(root(), `${target.name}.part`);
  remove(part);
  try {
    const { uri, headers } = media.source(path);
    await File.downloadFileAsync(uri, part, { headers, idempotent: true });
    if (part.size !== bytes) throw new Error("Incomplete");
    part.moveSync(target, { overwrite: true });
  } finally {
    remove(new File(root(), `${target.name}.part`));
  }
};

const gather = async (manifest: SpriteManifest, media: MediaApi | null): Promise<KeptSprites> => {
  const atlases = new Map<string, string>();
  for (const { atlas, bytes } of Object.values(manifest.slots)) {
    const name = fileName(atlas);
    if (!name || atlases.has(atlas)) continue;
    const here = () => new File(root(), name);
    try {
      if (here().size !== bytes && media) await fetchAtlas(media, atlas, bytes, here());
      if (here().size === bytes) atlases.set(atlas, here().uri);
    } catch {
      // The bundled picture stands in until it can be fetched.
    }
  }
  return { manifest, atlases };
};

export const spriteCache: SpriteCache = {
  load: async () => {
    const file = new File(root(), manifestName);
    if (!file.exists) return null;
    return gather(JSON.parse(file.textSync()) as SpriteManifest, null);
  },
  keep: async (manifest, media) => {
    root().create({ idempotent: true, intermediates: true });
    const kept = await gather(manifest, media);
    const draft = new File(root(), "manifest.tmp");
    remove(draft);
    draft.create();
    draft.writeSync(JSON.stringify(manifest));
    draft.moveSync(new File(root(), manifestName), { overwrite: true });
    const wanted = new Set([manifestName, ...[...kept.atlases.keys()].map(fileName)]);
    for (const entry of root().list()) if (!wanted.has(entry.name)) remove(entry);
    return kept;
  },
  clear: async () => remove(root()),
};

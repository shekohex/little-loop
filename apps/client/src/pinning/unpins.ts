/**
 * How often the app was unpinned during child mode without being let go, for the
 * grown-up to read. Only what was seen: not if the app was closed first.
 */
import { deviceStore } from "../device/store";

const key = "littleloop.unpins";

export interface Unpins {
  readonly count: number;
  /** When the last one was seen. */
  readonly last: number;
}

export const readUnpins = async (): Promise<Unpins | null> => {
  const stored = await deviceStore.get(key);
  return stored ? (JSON.parse(stored) as Unpins) : null;
};

export const noteUnpin = async () => {
  const before = await readUnpins();
  const next: Unpins = { count: (before?.count ?? 0) + 1, last: Date.now() };
  await deviceStore.set(key, JSON.stringify(next));
};

export const clearUnpins = () => deviceStore.remove(key);

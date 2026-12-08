/**
 * A sum a young child cannot do, asked before any PIN can be chosen. It is not
 * proof of anything: it only stops small hands. Three misses pause it for a
 * minute, which survives reloading.
 */
import { deviceStore } from "../device/store";

const key = "littleloop.grown-up";
const freeMisses = 3;
const pauseMs = 60_000;

export interface Question {
  readonly left: number;
  readonly right: number;
}

const between = (low: number, high: number) => low + Math.floor(Math.random() * (high - low + 1));

export const newQuestion = (): Question => ({ left: between(12, 19), right: between(3, 9) });

interface Record {
  readonly misses: number;
  readonly pausedUntil: number;
}

const read = async (): Promise<Record> => {
  const value = await deviceStore.get(key);
  return value === null ? { misses: 0, pausedUntil: 0 } : (JSON.parse(value) as Record);
};

export const pausedUntil = async () => (await read()).pausedUntil;

/** True if right. A miss may start a pause, whose end is returned. */
export const answer = async ({ left, right }: Question, value: number) => {
  if (value === left * right) {
    await deviceStore.remove(key);
    return { ok: true, pausedUntil: 0 };
  }
  const misses = (await read()).misses + 1;
  const until = misses >= freeMisses ? Date.now() + pauseMs : 0;
  const next = { misses: until ? 0 : misses, pausedUntil: until };
  await deviceStore.set(key, JSON.stringify(next));
  return { ok: false, pausedUntil: until };
};

/**
 * This device's viewing limit and how much of the current session is used. Kept
 * on the device, so reloading, reopening or changing albums changes nothing.
 * Time is only ever added; a new session, which only the parent screens can
 * start, is the one way back to zero.
 *
 * It is a limit for a young child, not a defence against someone who can edit
 * the browser's storage.
 */
import { deviceStore } from "../device/store";

const key = "littleloop.viewing";

/** In minutes; `null` is no limit. The single minute is for trying it out. */
export const limitChoices: ReadonlyArray<number | null> = [
  null,
  ...(__DEV__ ? [1] : []),
  10,
  15,
  20,
  30,
];

export interface Allowance {
  readonly limitMinutes: number | null;
  /** Changes with every new session, so old counts cannot be mixed in. */
  readonly sessionId: string;
  readonly usedMs: number;
}

export const isUp = ({ limitMinutes, usedMs }: Allowance) =>
  limitMinutes !== null && usedMs >= limitMinutes * 60_000;

const unset: Allowance = { limitMinutes: null, sessionId: "none", usedMs: 0 };
/** A record that cannot be read asks for a grown-up rather than guessing. */
const unreadable: Allowance = { limitMinutes: 15, sessionId: "unreadable", usedMs: 15 * 60_000 };

const parse = (text: string): Allowance => {
  try {
    const { limitMinutes, sessionId, usedMs } = JSON.parse(text) as Allowance;
    const limit = limitMinutes === null || (Number.isInteger(limitMinutes) && limitMinutes >= 0);
    if (limit && typeof sessionId === "string" && Number.isFinite(usedMs) && usedMs >= 0) {
      return { limitMinutes, sessionId, usedMs };
    }
  } catch {
    // Falls through.
  }
  return unreadable;
};

const stored = async () => {
  const text = await deviceStore.get(key).catch(() => null);
  return text === null ? null : parse(text);
};

const save = async (allowance: Allowance) => {
  // Storage may be unavailable; the count then lasts as long as the app does.
  await deviceStore.set(key, JSON.stringify(allowance)).catch(() => {});
  return allowance;
};

/** Reads and writes take turns, so two ticks cannot overwrite each other. */
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>) => {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
};

export const readAllowance = () => inTurn(async () => (await stored()) ?? unset);

/** Adds watched time to what is stored, never ending up below what was `seen`. */
export const spend = (seen: Allowance, milliseconds: number) =>
  inTurn(async () => {
    const current = (await stored()) ?? seen;
    if (current.limitMinutes === null) return current;
    const used =
      current.sessionId === seen.sessionId ? Math.max(current.usedMs, seen.usedMs) : current.usedMs;
    return save({ ...current, usedMs: used + Math.round(milliseconds) });
  });

/** Sets the limit and starts counting from zero. For parent screens only. */
export const startSession = (limitMinutes: number | null) =>
  inTurn(() =>
    save({
      limitMinutes,
      sessionId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      usedMs: 0,
    }),
  );

/** The viewing limit of the device that is playing, for the backends where that is this device. */
export const deviceViewing = {
  viewing: async (_householdId: string) => readAllowance(),
  startViewing: async (_householdId: string, limitMinutes: number | null) =>
    startSession(limitMinutes),
};

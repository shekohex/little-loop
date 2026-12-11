/**
 * The last list of children heard, for a device that keeps videos and so can open
 * with no connection. Without it a device shared by several would not know to ask
 * who is watching, and would offer each of them everything it holds.
 */
import type { ChildEntry } from "../backend/types.ts";
import { deviceStore } from "../device/store";

const key = "littleloop.children";

export const keepChildren = (householdId: string, children: ReadonlyArray<ChildEntry>) =>
  deviceStore.set(key, JSON.stringify({ householdId, children })).catch(() => {});

export const keptChildren = async (householdId: string) => {
  try {
    const kept = JSON.parse((await deviceStore.get(key)) ?? "null") as {
      householdId: string;
      children: ReadonlyArray<ChildEntry>;
    } | null;
    return kept?.householdId === householdId ? kept.children : null;
  } catch {
    return null;
  }
};

export const forgetChildren = () => deviceStore.remove(key).catch(() => {});

/**
 * Whether this household is unlocked (store build). Three things can unlock it:
 *
 * - `purchased`: Google Play says this phone's Google account owns
 *   `household_unlock` (`billing.ts` keeps it up to date), or
 * - `told`: a paired grown-up's phone said the household is unlocked, over the
 *   LAN link's mutual-TLS channel (`PUT /v1/entitlement`, `{unlocked}`). That is
 *   all a child device ever learns: a yes or a no, never a purchase token or any
 *   billing identifier.
 * - `household`: in Self-hosted, another parent's app marked the server household
 *   unlocked (`PUT /api/households/:id/entitlement`). The same yes or no.
 *
 * The answer is cached in the keystore, so it works offline and across restarts.
 * It is read synchronously (the libraries check it before they write), and the
 * unlock screen subscribes to changes.
 */
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";

const key = "littleloop.entitlement";

export interface EntitlementState {
  /** Play says this phone owns the unlock (cached; refreshed when a grown-up opens the app). */
  readonly purchased: boolean;
  /** Play says a purchase is waiting for payment (cash, a slow bank). Nothing is unlocked yet. */
  readonly pending: boolean;
  /** A paired grown-up's phone, or the child device it manages, says the household is unlocked. */
  readonly told: boolean;
  /**
   * Self-hosted: another parent of this server household says it is unlocked
   * (`household.unlock`). Their word, not this phone's, so it is kept apart and
   * dropped with the account, the server or the mode.
   */
  readonly household: boolean;
  /** When Play was last asked and answered, in milliseconds. */
  readonly checkedAt: number | null;
  /** The last purchase was taken back (a refund). Only a message; nothing already stored is touched. */
  readonly revoked: boolean;
}

const none: EntitlementState = {
  purchased: false,
  pending: false,
  told: false,
  household: false,
  checkedAt: null,
  revoked: false,
};

const load = (): EntitlementState => {
  try {
    const stored = SecureStore.getItem(key);
    return stored ? { ...none, ...(JSON.parse(stored) as Partial<EntitlementState>) } : none;
  } catch {
    return none;
  }
};

let state = load();
const listeners = new Set<() => void>();

const set = (next: Partial<EntitlementState>) => {
  const merged = { ...state, ...next };
  if (JSON.stringify(merged) === JSON.stringify(state)) return;
  state = merged;
  try {
    SecureStore.setItem(key, JSON.stringify(state));
  } catch {
    // The answer still holds in memory until the app closes.
  }
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Not unlocked means the free tier's limits apply to new videos, albums, children and devices. */
export const isUnlocked = (of: EntitlementState) => of.purchased || of.told || of.household;

export const entitlement = {
  unlocked: () => isUnlocked(state),
  /** Only this phone's own purchase, which is what it may tell the devices it manages. */
  owns: () => state.purchased,
  snapshot: () => state,
  subscribe,
  /** Play's answer. `revoked` is set when a purchase this phone had is gone. */
  setPlay: (play: { purchased: boolean; pending: boolean }) =>
    set({
      purchased: play.purchased,
      pending: play.pending,
      checkedAt: Date.now(),
      revoked: state.purchased && !play.purchased ? true : play.purchased ? false : state.revoked,
    }),
  setTold: (told: boolean) => set({ told }),
  /** Another parent's mark, as the server household last said it. */
  setHousehold: (household: boolean) => set({ household }),
};

export const useEntitlement = () => useSyncExternalStore(subscribe, () => state);

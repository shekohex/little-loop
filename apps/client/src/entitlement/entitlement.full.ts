/** The full build and the web app have no limits: everything is always unlocked. */
import type { EntitlementState } from "./entitlement.ts";

const state: EntitlementState = {
  purchased: true,
  pending: false,
  told: false,
  household: false,
  checkedAt: null,
  revoked: false,
};

export type { EntitlementState };

export const isUnlocked = (_of: EntitlementState) => true;

export const entitlement = {
  unlocked: () => true,
  owns: () => true,
  snapshot: () => state,
  subscribe: (_listener: () => void) => () => {},
  setPlay: (_play: { purchased: boolean; pending: boolean }) => {},
  setTold: (_told: boolean) => {},
  setHousehold: (_household: boolean) => {},
};

export const useEntitlement = () => state;

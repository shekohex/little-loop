/** The last feed the server gave, in memory only. */
import type { ChildFeed } from "@littleloop/shared";

let kept: { readonly householdId: string; readonly feed: ChildFeed } | null = null;

export const keptFeed = (householdId: string) =>
  kept?.householdId === householdId ? kept.feed : null;

export const keepFeed = (householdId: string, feed: ChildFeed) => {
  kept = { householdId, feed };
};

export const dropKeptFeed = () => {
  kept = null;
};

/** The last feed the server gave, in memory only. */
import type { ChildFeed } from "@littleloop/shared";

export interface Heard {
  readonly feed: ChildFeed;
  /** The household's: the same, unless `feed` is one child's among several. */
  readonly whole: ChildFeed;
}

let kept: { readonly householdId: string; readonly heard: Heard } | null = null;

export const keptFeed = (householdId: string) =>
  kept?.householdId === householdId ? kept.heard : null;

export const keepFeed = (householdId: string, heard: Heard) => {
  kept = { householdId, heard };
};

export const dropKeptFeed = () => {
  kept = null;
};

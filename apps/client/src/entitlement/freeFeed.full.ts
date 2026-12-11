/** The full build has no limits: a child's device plays what it is given. */
import type { ChildFeed } from "@littleloop/shared";

export const freeAlbums = (made: ReadonlyArray<string>) => [...made];

export const limitFeed = (feed: ChildFeed, _whole: ChildFeed, _unlocked: boolean): ChildFeed =>
  feed;

export const hiddenVideos = (_whole: ChildFeed, _unlocked: boolean): ReadonlySet<string> =>
  new Set();

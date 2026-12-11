/**
 * Videos kept on this device: the ones a parent downloads, and the ones a child has
 * watched, which make way when space runs low. A parent sees them as one list.
 * Android only; the web says so instead.
 */
import type { ChildFeed, ChildVideo } from "@littleloop/shared";

export interface DownloadState {
  /** Bytes on this device, by video id. */
  readonly files: ReadonlyMap<string, number>;
  readonly waiting: ReadonlySet<string>;
  readonly failed: ReadonlySet<string>;
  /** Whether what a child watches is kept. On unless a parent turned it off. */
  readonly keeping: boolean;
}

export interface Downloads {
  readonly supported: boolean;
  readonly subscribe: (listener: () => void) => () => void;
  /** The same object until something changes. */
  readonly state: () => DownloadState;
  /** A parent's choice: these stay until a parent removes them. */
  readonly add: (videos: ReadonlyArray<ChildVideo>) => void;
  /**
   * The child watched this one: keep it for next time. The least recently watched
   * copies are deleted to leave the device its free space.
   */
  readonly keepWatched: (video: ChildVideo) => void;
  /** Turning it off keeps nothing new; what is kept already stays. */
  readonly setKeeping: (keeping: boolean) => void;
  /** Deletes this device's copies only. The server keeps the video. */
  readonly remove: (ids: ReadonlyArray<string>) => void;
  readonly removeAll: () => void;
  /**
   * The server just said what may be watched: keep nothing else. With a child's own
   * feed (`childId`), what may be kept is the whole household's (`everything`), since
   * a child's feed holds only what their albums allow, and the child's feed itself is
   * kept to be offered offline.
   */
  readonly reconcile: (
    householdId: string,
    feed: ChildFeed,
    child?: { readonly childId: string; readonly everything: ChildFeed },
    /** Videos this device may not play, so nothing keeps them unasked. */
    hidden?: ReadonlySet<string>,
  ) => void;
  /** The household's whole feed as last heard, downloaded or not. */
  readonly heard: (householdId: string) => ChildFeed | null;
  /** What can be watched with no connection, or `null` if nothing can. */
  readonly offlineFeed: (householdId: string, childId?: string | null) => ChildFeed | null;
  readonly freeBytes: () => number;
  /** Temporary files and watched copies: what a parent downloaded stays. */
  readonly clearCache: () => Promise<void>;
}

const nothing: DownloadState = {
  files: new Map(),
  waiting: new Set(),
  failed: new Set(),
  keeping: false,
};

/** For a backend that keeps no copies of its own. */
export const noDownloads: Downloads = {
  supported: false,
  subscribe: () => () => {},
  state: () => nothing,
  add: () => {},
  keepWatched: () => {},
  setKeeping: () => {},
  remove: () => {},
  removeAll: () => {},
  reconcile: () => {},
  heard: () => null,
  offlineFeed: () => null,
  freeBytes: () => 0,
  clearCache: async () => {},
};

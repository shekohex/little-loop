/** Videos kept on this device. Android only; the web says so instead. */
import type { ChildFeed, ChildVideo } from "@littleloop/shared";

export interface DownloadState {
  /** Bytes on this device, by video id. */
  readonly files: ReadonlyMap<string, number>;
  readonly waiting: ReadonlySet<string>;
  readonly failed: ReadonlySet<string>;
}

export interface Downloads {
  readonly supported: boolean;
  readonly subscribe: (listener: () => void) => () => void;
  /** The same object until something changes. */
  readonly state: () => DownloadState;
  readonly add: (videos: ReadonlyArray<ChildVideo>) => void;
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
  ) => void;
  /** What can be watched with no connection, or `null` if nothing can. */
  readonly offlineFeed: (householdId: string, childId?: string | null) => ChildFeed | null;
  readonly freeBytes: () => number;
  /** Temporary files only: downloads stay. */
  readonly clearCache: () => Promise<void>;
}

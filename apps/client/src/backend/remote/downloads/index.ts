/** Web and the iPhone PWA play online only. */
import type { DownloadState, Downloads } from "../../downloads.ts";

const nothing: DownloadState = { files: new Map(), waiting: new Set(), failed: new Set() };

export const downloads: Downloads = {
  supported: false,
  subscribe: () => () => {},
  state: () => nothing,
  add: () => {},
  remove: () => {},
  removeAll: () => {},
  reconcile: () => {},
  offlineFeed: () => null,
  freeBytes: () => 0,
  clearCache: async () => {},
};

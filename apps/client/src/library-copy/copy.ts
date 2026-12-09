/** Web: the browser has no library of its own to copy from or to. */
import type { CopyContext, CopyDirection, CopyProgress, CopySummary } from "./types.ts";

export const copySupported = false;

const idle = (direction: CopyDirection): CopyProgress => ({
  direction,
  phase: "idle",
  total: 0,
  done: 0,
  failed: 0,
  waiting: 0,
  current: null,
  problem: null,
});

const kept = { "to-server": idle("to-server"), "to-device": idle("to-device") };

export const copyLibrary = {
  progress: (direction: CopyDirection) => kept[direction],
  subscribe: (_listener: () => void) => () => {},
  summary: async (_direction: CopyDirection, _context: CopyContext): Promise<CopySummary> => ({
    eligible: 0,
    copied: 0,
    pending: 0,
    interrupted: false,
  }),
  start: (_direction: CopyDirection, _context: CopyContext) => {},
  cancel: async () => {},
  running: () => null as CopyDirection | null,
};

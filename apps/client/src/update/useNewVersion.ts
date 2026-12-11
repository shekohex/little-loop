import type { NewVersion } from "./types.ts";

export function useNewVersion(): NewVersion {
  return { ready: false, apply: () => {} };
}

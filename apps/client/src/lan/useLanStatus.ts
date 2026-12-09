import { useCallback, useSyncExternalStore } from "react";
import { useBackend } from "../backend/BackendProvider.tsx";
import type { LanStatus } from "../backend/types.ts";

const none = () => () => {};

/** The child devices this phone manages, live: which can be seen and what is waiting. `null` outside LAN mode. */
export const useLanStatus = (): LanStatus | null => {
  const { lan } = useBackend();
  const subscribe = useCallback(
    (listener: () => void) => lan?.subscribe(listener) ?? none(),
    [lan],
  );
  return useSyncExternalStore(
    subscribe,
    () => lan?.status() ?? null,
    () => null,
  );
};

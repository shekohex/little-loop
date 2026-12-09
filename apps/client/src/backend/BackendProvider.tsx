import { createContext, type ReactNode, useContext, useState } from "react";
import { createBackend } from "./create.ts";
import { readBackendMode } from "./mode";
import type { Backend, BackendCapabilities } from "./types.ts";

const BackendContext = createContext<Backend | null>(null);

/**
 * Chooses the backend once, from the persisted mode, and gives it to every
 * screen. Changing the mode restarts the app, so it is never swapped mid-use.
 */
export function BackendProvider({ children }: { children: ReactNode }) {
  const [backend] = useState(() => createBackend(readBackendMode()));
  return <BackendContext.Provider value={backend}>{children}</BackendContext.Provider>;
}

export const useBackend = () => {
  const backend = useContext(BackendContext);
  if (!backend) throw new Error("useBackend outside BackendProvider");
  return backend;
};

/** What the active backend can do: screens hide a feature by reading this. */
export const useCapabilities = (): BackendCapabilities => useBackend().capabilities;

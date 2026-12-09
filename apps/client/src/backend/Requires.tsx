import { Redirect } from "expo-router";
import type { ReactNode } from "react";
import { useCapabilities } from "./BackendProvider.tsx";
import type { BackendCapabilities } from "./types.ts";

/**
 * Wraps a screen only some backends can provide. Where it is missing, a typed
 * address or the back button lands on the app's own start instead.
 */
export function Requires({
  capability,
  children,
}: {
  capability: keyof BackendCapabilities;
  children: ReactNode;
}) {
  const capabilities = useCapabilities();
  return capabilities[capability] ? children : <Redirect href="/" />;
}

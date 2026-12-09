/**
 * Starts the LAN service again when the app opens, if a grown-up left it on.
 * Opening the app is the one moment Android lets a foreground service begin, so
 * this is where it comes back after the phone restarted or the app was killed.
 */
import { useLingui } from "@lingui/react/macro";
import { type ReactNode, useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { type HostText, lanHost } from "./host";

/** What the notification and the device's name to a phone say, in the app's language. */
export const useHostText = (): HostText => {
  const { t } = useLingui();
  return {
    title: t`LittleLoop is open to a parent's phone`,
    text: t`A phone on this Wi-Fi can manage the videos on this device.`,
    deviceName: t`Child's device`,
  };
};

export function LanHostProvider({ children }: { children: ReactNode }) {
  const { capabilities } = useBackend();
  const text = useRef(useHostText());
  useEffect(() => {
    // Once: a language change must not restart the service.
    if (capabilities.lanHost) void lanHost?.resume(text.current);
  }, [capabilities.lanHost]);
  return children;
}

const none = () => () => {};
const empty = { info: null, peers: [] } as const;

/** The service, the pairing and the paired phones, live. `null` where there is no LAN host. */
export const useLanHost = () => {
  const subscribe = useCallback(
    (listener: () => void) => lanHost?.subscribe(listener) ?? none(),
    [],
  );
  const snapshot = useSyncExternalStore(
    subscribe,
    () => lanHost?.snapshot() ?? empty,
    () => empty,
  );
  return lanHost ? { host: lanHost, snapshot } : null;
};

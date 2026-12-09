/** What the child screens need to know about the device they are on. */
import { useNetworkState } from "expo-network";
import { useEffect, useState } from "react";
import { AccessibilityInfo, AppState } from "react-native";
import { useBackend } from "../backend/BackendProvider.tsx";

/**
 * False once the device itself says it has no connection. A backend that keeps
 * everything on the device never needs one, so for it this is always true.
 */
export const useOnline = () => {
  const { needsNetwork } = useBackend().capabilities;
  const connected = useNetworkState().isConnected !== false;
  return !needsNetwork || connected;
};

/** The app is in front: not backgrounded, and on web the tab is showing. */
export const useForeground = () => {
  const [foreground, setForeground] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) =>
      setForeground(state === "active"),
    );
    return () => listener?.remove();
  }, []);
  return foreground;
};

export const useReducedMotion = () => {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => listener?.remove();
  }, []);
  return reduced;
};

import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";

/**
 * Something Android's settings decide: read again on every return to the screen
 * or to the app, since that is where it changes. `read` must not change.
 */
export const useOnReturn = <T>(read: () => T) => {
  const [state, setState] = useState(read);
  const again = useCallback(() => setState(read()), [read]);
  useFocusEffect(
    useCallback(() => {
      again();
      const subscription = AppState.addEventListener("change", (next) => {
        if (next === "active") again();
      });
      return () => subscription.remove();
    }, [again]),
  );
  return [state, again] as const;
};

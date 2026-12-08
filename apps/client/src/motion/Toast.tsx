/** A word that something worked, sliding up from the bottom and leaving by itself. */
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Txt } from "../components/Txt.tsx";
import { useMotion } from "./MotionProvider.tsx";
import { Tick } from "./Tick.tsx";

const shownMs = 2800;

const ToastContext = createContext<((message: string) => void) | null>(null);

function Toast({ message, onGone }: { message: string; onGone: () => void }) {
  const { still } = useMotion();
  const insets = useSafeAreaInsets();
  const up = useSharedValue(0);
  const shown = useSharedValue(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: one life per toast
  useEffect(() => {
    shown.value = withTiming(1, { duration: 180 });
    up.value = still ? 1 : withSpring(1, { mass: 1, damping: 14, stiffness: 180 });
    const leave = setTimeout(() => {
      shown.value = withTiming(0, { duration: 220 });
      if (!still) up.value = withTiming(0, { duration: 220 });
    }, shownMs);
    const gone = setTimeout(onGone, shownMs + 260);
    return () => {
      clearTimeout(leave);
      clearTimeout(gone);
    };
  }, []);

  const slide = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - up.value) * 90 }],
  }));

  return (
    <View style={[styles.rail, { bottom: insets.bottom + 88 }]} pointerEvents="none">
      <Animated.View role="status" style={[styles.toast, slide]}>
        <Tick />
        <Txt weight="label" color={colors.onPlum} style={styles.text}>
          {message}
        </Txt>
      </Animated.View>
    </View>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const show = useCallback(
    (message: string) => setToast((last) => ({ id: (last?.id ?? 0) + 1, message })),
    [],
  );
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && <Toast key={toast.id} message={toast.message} onGone={() => setToast(null)} />}
    </ToastContext.Provider>
  );
}

export const useToast = () => {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast outside ToastProvider");
  return show;
};

const styles = StyleSheet.create({
  rail: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    paddingHorizontal: spacing.l,
  },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    maxWidth: 440,
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.l,
    borderRadius: radii.card,
    backgroundColor: colors.brandPlum,
    boxShadow: "0 6px 18px rgba(34, 24, 39, 0.3)",
  },
  text: { flexShrink: 1 },
});

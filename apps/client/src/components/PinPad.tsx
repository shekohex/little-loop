import { useLingui } from "@lingui/react/macro";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { useEffect } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useMotion } from "../motion/MotionProvider.tsx";
import { pinLength } from "../pin/pin.ts";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

const rows = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  ["delete", "0", ""],
] as const;

// Numbers keep their order in right-to-left layouts. Web and native spell it
// differently.
const leftToRight = (
  Platform.OS === "web" ? { writingDirection: "ltr" } : { direction: "ltr" }
) as ViewStyle;

/** Pops into its box. */
function Dot() {
  const { still } = useMotion();
  const size = useSharedValue(still ? 1 : 0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as it appears
  useEffect(() => {
    if (!still) size.value = withSpring(1, { mass: 1, damping: 15, stiffness: 380 });
  }, []);
  const popped = useAnimatedStyle(() => ({ transform: [{ scale: size.value }] }));
  return <Animated.View style={[styles.dot, popped]} />;
}

/**
 * The row of boxes shakes its head at a wrong PIN and hops at a right one. With
 * motion off the colour alone says which.
 */
function useVerdict(result: Verdict) {
  const { still, haptic } = useMotion();
  const sideways = useSharedValue(0);
  const size = useSharedValue(1);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each verdict
  useEffect(() => {
    if (!result) return;
    haptic(result === "right" ? "success" : "error");
    if (still) return;
    if (result === "wrong") {
      const to = (x: number) => withTiming(x, { duration: 55 });
      sideways.value = withSequence(to(-16), to(16), to(-12), to(12), to(-6), to(0));
    } else {
      size.value = withSequence(
        withSpring(1.1, { mass: 1, damping: 10, stiffness: 400 }),
        withSpring(1, { mass: 1, damping: 9, stiffness: 240 }),
      );
    }
  }, [result]);
  return useAnimatedStyle(() => ({
    transform: [{ translateX: sideways.value }, { scale: size.value }],
  }));
}

export type Verdict = "right" | "wrong" | null;

/**
 * Six dots and a keypad. Digits read left to right in both languages, as on a
 * phone dialler. A hardware keyboard works too.
 */
export function PinPad({
  value,
  onChange,
  disabled = false,
  result = null,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** What became of the PIN just typed. */
  result?: Verdict;
}) {
  const { t } = useLingui();
  const short = useWindowDimensions().height < 760;
  const entered = value.length;
  const { haptic } = useMotion();
  const verdict = useVerdict(result);
  const total = pinLength;

  const press = (key: string) => {
    if (disabled) return;
    haptic("tap");
    if (key === "delete") onChange(value.slice(0, -1));
    else if (value.length < pinLength) onChange(value + key);
  };

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onKey = (event: KeyboardEvent) => {
      if (/^[0-9]$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") press("delete");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <View style={[styles.pad, leftToRight]}>
      <Animated.View
        style={[styles.boxes, verdict]}
        aria-live="polite"
        aria-label={t`${entered} of ${total} digits entered`}
      >
        {Array.from({ length: pinLength }, (_, index) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: the boxes are fixed positions
            key={index}
            style={[
              styles.box,
              result === "wrong" && styles.wrong,
              result === "right" && styles.right,
            ]}
          >
            {index < value.length && <Dot />}
          </View>
        ))}
      </Animated.View>
      <View style={styles.keys}>
        {rows.map((row) => (
          <View key={row.join()} style={styles.row}>
            {row.map((key) =>
              key === "" ? (
                <View key="blank" style={styles.blank} />
              ) : (
                <Pressable
                  key={key}
                  role="button"
                  aria-label={key === "delete" ? t`Delete` : key}
                  disabled={disabled}
                  onPress={() => press(key)}
                  style={({ pressed }) => [
                    styles.key,
                    short && styles.keyShort,
                    { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 },
                  ]}
                >
                  {key === "delete" ? (
                    <Icon name="backspace" size={28} />
                  ) : (
                    <Txt size="screenHeading" weight="heading">
                      {key}
                    </Txt>
                  )}
                </Pressable>
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { gap: spacing.l },
  boxes: { flexDirection: "row", justifyContent: "center", gap: spacing.s },
  box: {
    width: 44,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
  },
  wrong: { backgroundColor: "#C44C5540" },
  right: { backgroundColor: colors.brandMint },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.textInk },
  keys: { gap: spacing.s },
  row: { flexDirection: "row", gap: spacing.s },
  key: {
    flex: 1,
    minHeight: touchTarget.child,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
  },
  keyShort: { minHeight: touchTarget.minimum },
  blank: { flex: 1 },
});

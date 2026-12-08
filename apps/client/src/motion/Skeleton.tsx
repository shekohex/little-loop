/** The shape of what is coming, with a light passing over it. */
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useEffect, useState } from "react";
import { type DimensionValue, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useMotion } from "./MotionProvider.tsx";

export function Skeleton({
  height,
  width = "100%",
  radius = radii.card,
}: {
  height: number;
  width?: DimensionValue;
  radius?: number;
}) {
  const { still } = useMotion();
  const [measured, setMeasured] = useState(0);
  const sweep = useSharedValue(0);

  useEffect(() => {
    if (still) return;
    sweep.value = 0;
    sweep.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1, false);
  }, [still, sweep]);

  const light = useAnimatedStyle(() => ({
    transform: [{ translateX: (sweep.value * 2 - 1) * measured }],
  }));

  return (
    <View
      aria-hidden
      onLayout={(event) => setMeasured(event.nativeEvent.layout.width)}
      style={[styles.block, { height, width, borderRadius: radius }]}
    >
      {!still && measured > 0 && <Animated.View style={[styles.light, light]} />}
    </View>
  );
}

/** A list that is still loading. */
export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <View style={styles.rows}>
      {Array.from({ length: rows }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have only a position
        <View key={index} style={styles.row}>
          <Skeleton height={72} width={72} />
          <View style={styles.lines}>
            <Skeleton height={18} width="80%" radius={9} />
            <Skeleton height={14} width="55%" radius={7} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { overflow: "hidden", backgroundColor: colors.surfaceSand },
  light: {
    position: "absolute",
    top: 0,
    bottom: 0,
    // Centred, so it sweeps the same way whichever way the layout runs.
    alignSelf: "center",
    width: "45%",
    backgroundColor: "#FFFFFFA6",
  },
  rows: { alignSelf: "stretch", gap: spacing.m },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  lines: { flex: 1, gap: spacing.s },
});

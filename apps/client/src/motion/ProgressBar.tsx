/** A bar that glides to where the work has got to. */
import { colors } from "@littleloop/ui-tokens";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useMotion } from "./MotionProvider.tsx";

export function ProgressBar({ percent, label }: { percent: number; label: string }) {
  const { still } = useMotion();
  const width = useSharedValue(percent);

  useEffect(() => {
    // About as long as the gap between two reports, so it never seems stuck.
    width.value = still
      ? percent
      : withTiming(percent, { duration: 900, easing: Easing.out(Easing.quad) });
  }, [percent, still, width]);

  const filled = useAnimatedStyle(() => ({ width: `${width.value}%` }));

  return (
    <View
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      style={styles.track}
    >
      <Animated.View style={[styles.fill, filled]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 14, overflow: "hidden", borderRadius: 7, backgroundColor: colors.surfaceSand },
  fill: { height: 14, borderRadius: 7, backgroundColor: colors.brandPlum },
});

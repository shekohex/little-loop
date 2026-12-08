/**
 * Comes in a beat after the one before it: rising and settling, or only fading
 * when screen transitions are off.
 */
import { type ReactNode, useEffect } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useMotion } from "./MotionProvider.tsx";

export function Arrival({
  order = 0,
  children,
  style,
}: {
  order?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { transitions } = useMotion();
  const shown = useSharedValue(0);
  const risen = useSharedValue(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as it appears
  useEffect(() => {
    const wait = Math.min(order, 8) * 70;
    shown.value = withDelay(wait, withTiming(1, { duration: 220 }));
    risen.value = transitions
      ? withDelay(wait, withSpring(1, { mass: 1, damping: 12, stiffness: 160 }))
      : 1;
  }, []);

  const entering = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - risen.value) * 28 }, { scale: 0.94 + risen.value * 0.06 }],
  }));

  return <Animated.View style={[style, entering]}>{children}</Animated.View>;
}

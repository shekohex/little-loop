/** Breathes gently, to say something is being waited for. */
import { type ReactNode, useEffect } from "react";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useMotion } from "./MotionProvider.tsx";

export function Pulse({ children }: { children: ReactNode }) {
  const { still } = useMotion();
  const breath = useSharedValue(0);

  useEffect(() => {
    breath.value = 0;
    if (still) return;
    breath.value = withRepeat(
      withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    return () => cancelAnimation(breath);
  }, [still, breath]);

  const grown = useAnimatedStyle(() => ({ transform: [{ scale: 1 + breath.value * 0.03 }] }));
  return <Animated.View style={grown}>{children}</Animated.View>;
}

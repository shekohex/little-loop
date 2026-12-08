/** Something that gives under a finger and springs back. */
import type { ReactNode } from "react";
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useMotion } from "./MotionProvider.tsx";

export function Squishy({
  children,
  style,
  outer,
  ...press
}: Omit<PressableProps, "style" | "children"> & {
  children: ReactNode;
  style: StyleProp<ViewStyle>;
  /** For the wrapper that moves, such as `flex: 1`. */
  outer?: StyleProp<ViewStyle>;
}) {
  const { still } = useMotion();
  const pressed = useSharedValue(0);
  const give = useAnimatedStyle(() => ({ transform: [{ scale: 1 - pressed.value * 0.06 }] }));
  return (
    <Animated.View style={[outer, give]}>
      <Pressable
        {...press}
        onPressIn={() => {
          if (!still) pressed.value = withSpring(1, { mass: 1, damping: 18, stiffness: 420 });
        }}
        onPressOut={() => {
          if (!still) pressed.value = withSpring(0, { mass: 1, damping: 7, stiffness: 260 });
        }}
        style={({ pressed: down }) => [style, down && still && { opacity: 0.85 }]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

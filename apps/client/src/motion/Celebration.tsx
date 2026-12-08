/** A grown-up's job well done: the pack's picture, confetti and a tap of thanks. */
import { useEffect } from "react";
import { View } from "react-native";
import { Sprite } from "../sprites/Sprite.tsx";
import { Confetti } from "./Confetti.tsx";
import { useMotion } from "./MotionProvider.tsx";

export function Celebration({
  slot = "parent.done",
  size = 190,
}: {
  slot?: "parent.done" | "celebrate.hop";
  size?: number;
}) {
  const { haptic } = useMotion();
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as it appears
  useEffect(() => haptic("success"), []);
  return (
    <View style={{ width: size, height: size, alignSelf: "center" }}>
      <Sprite slot={slot} size={size} />
      <Confetti />
    </View>
  );
}

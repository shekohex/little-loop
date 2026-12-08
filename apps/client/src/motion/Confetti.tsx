/** A short burst of paper in the palette's colours, thrown from the middle of its box. */
import { colors } from "@littleloop/ui-tokens";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useMotion } from "./MotionProvider.tsx";

const inks = [
  colors.brandMint,
  colors.brandButter,
  colors.brandPlum,
  colors.alertCoral,
  colors.surfaceLavender,
];
const seconds = 1.8;
const gravity = 520;

const scatter = () =>
  Array.from({ length: 44 }, (_, index) => {
    // Mostly upwards, to fall past the picture.
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5;
    const speed = 150 + Math.random() * 230;
    return {
      id: index,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      spin: (Math.random() - 0.5) * 900,
      width: 7 + Math.random() * 6,
      round: index % 3 === 0,
      color: inks[index % inks.length],
    };
  });

type Piece = ReturnType<typeof scatter>[number];

function Flake({ piece, time }: { piece: Piece; time: SharedValue<number> }) {
  const flight = useAnimatedStyle(() => {
    const t = time.value;
    return {
      opacity: t === 0 ? 0 : Math.min(1, (seconds - t) * 2),
      transform: [
        { translateX: piece.vx * t },
        { translateY: piece.vy * t + (gravity * t * t) / 2 },
        { rotate: `${piece.spin * t}deg` },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        styles.flake,
        {
          width: piece.width,
          height: piece.round ? piece.width : piece.width * 0.6,
          borderRadius: piece.round ? piece.width / 2 : 2,
          backgroundColor: piece.color,
        },
        flight,
      ]}
    />
  );
}

export function Confetti() {
  const { celebrations } = useMotion();
  const time = useSharedValue(0);
  const [pieces] = useState(scatter);

  useEffect(() => {
    if (!celebrations) return;
    time.value = 0;
    time.value = withTiming(seconds, { duration: seconds * 1000, easing: Easing.linear });
  }, [celebrations, time]);

  if (!celebrations) return null;
  return (
    <View style={styles.burst} pointerEvents="none" aria-hidden>
      {pieces.map((piece) => (
        <Flake key={piece.id} piece={piece} time={time} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  burst: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
    zIndex: 2,
  },
  flake: { position: "absolute" },
});

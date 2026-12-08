/** A tick in a circle that draws itself, for "saved". */
import { colors } from "@littleloop/ui-tokens";
import { useEffect } from "react";
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { useMotion } from "./MotionProvider.tsx";

const AnimatedPath = Animated.createAnimatedComponent(Path);
/** The length of the tick's two strokes, in the 24 by 24 drawing. */
const length = 17;

export function Tick({ size = 28 }: { size?: number }) {
  const { still } = useMotion();
  const drawn = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    if (still) {
      drawn.value = 1;
      return;
    }
    drawn.value = 0;
    drawn.value = withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic) });
  }, [still, drawn]);

  const stroke = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - drawn.value) }));

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Circle cx={12} cy={12} r={11} fill={colors.brandMint} />
      <AnimatedPath
        d="M6.5 12.5l3.8 3.8L17.5 8.8"
        fill="none"
        stroke={colors.textInk}
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={`${length} ${length}`}
        animatedProps={stroke}
      />
    </Svg>
  );
}

/** How one screen gives way to the next: a slide along the reading direction, or a fade. */
import { colors } from "@littleloop/ui-tokens";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { useMotion } from "./MotionProvider.tsx";

export const useScreenOptions = () => {
  const { transitions } = useMotion();
  const { isRtl } = useLocale();
  return {
    headerShown: false,
    contentStyle: { backgroundColor: colors.surfaceCream },
    animation: !transitions
      ? ("fade" as const)
      : isRtl
        ? ("slide_from_left" as const)
        : ("slide_from_right" as const),
  };
};

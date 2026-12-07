import {
  type Audience,
  colors,
  type FontWeightRole,
  fontFamily,
  fontSize,
  fonts,
} from "@littleloop/ui-tokens";
import { Text, type TextProps } from "react-native";
import { useLocale } from "../locale/LocaleProvider.tsx";

interface Props extends TextProps {
  size?: keyof typeof fontSize;
  weight?: FontWeightRole;
  /** Child-facing Arabic uses a rounder display face than adult screens. */
  audience?: Audience;
  color?: string;
  /** The product name is always set in the Latin wordmark face. */
  wordmark?: boolean;
}

export function Txt({
  size = "body",
  weight = "body",
  audience = "adult",
  color = colors.textInk,
  wordmark = false,
  style,
  ...props
}: Props) {
  const { script } = useLocale();
  const points = fontSize[size];
  return (
    <Text
      {...props}
      style={[
        {
          color,
          fontFamily: wordmark ? fonts.wordmark : fontFamily(script, audience, weight),
          fontSize: points,
          // Arabic needs more room above and below than Latin.
          lineHeight: Math.round(points * (script === "arabic" && !wordmark ? 1.6 : 1.35)),
        },
        style,
      ]}
    />
  );
}

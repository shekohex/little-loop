import { colors } from "@littleloop/ui-tokens";
import qrcode from "qrcode-generator";
import { View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

/** The blank border a scanner needs around the code, in modules. */
const margin = 4;

export function Qr({ text, size, label }: { text: string; size: number; label: string }) {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  let path = "";
  for (let row = 0; row < count; row += 1) {
    for (let column = 0; column < count; column += 1) {
      if (code.isDark(row, column)) path += `M${column + margin} ${row + margin}h1v1h-1z`;
    }
  }
  const side = count + margin * 2;
  return (
    <View role="img" aria-label={label}>
      <Svg width={size} height={size} viewBox={`0 0 ${side} ${side}`}>
        <Rect width={side} height={side} fill="#FFFFFF" />
        <Path d={path} fill={colors.textInk} />
      </Svg>
    </View>
  );
}

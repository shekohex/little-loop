import { useLingui } from "@lingui/react/macro";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { useEffect } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { pinLength } from "../pin/pin.ts";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

const rows = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  ["delete", "0", ""],
] as const;

// Numbers keep their order in right-to-left layouts. Web and native spell it
// differently.
const leftToRight = (
  Platform.OS === "web" ? { writingDirection: "ltr" } : { direction: "ltr" }
) as ViewStyle;

/**
 * Six dots and a keypad. Digits read left to right in both languages, as on a
 * phone dialler. A hardware keyboard works too.
 */
export function PinPad({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const { t } = useLingui();
  const short = useWindowDimensions().height < 760;
  const entered = value.length;
  const total = pinLength;

  const press = (key: string) => {
    if (disabled) return;
    if (key === "delete") onChange(value.slice(0, -1));
    else if (value.length < pinLength) onChange(value + key);
  };

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onKey = (event: KeyboardEvent) => {
      if (/^[0-9]$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") press("delete");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <View style={[styles.pad, leftToRight]}>
      <View
        style={styles.boxes}
        aria-live="polite"
        aria-label={t`${entered} of ${total} digits entered`}
      >
        {Array.from({ length: pinLength }, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the boxes are fixed positions
          <View key={index} style={styles.box}>
            {index < value.length && <View style={styles.dot} />}
          </View>
        ))}
      </View>
      <View style={styles.keys}>
        {rows.map((row) => (
          <View key={row.join()} style={styles.row}>
            {row.map((key) =>
              key === "" ? (
                <View key="blank" style={styles.blank} />
              ) : (
                <Pressable
                  key={key}
                  role="button"
                  aria-label={key === "delete" ? t`Delete` : key}
                  disabled={disabled}
                  onPress={() => press(key)}
                  style={({ pressed }) => [
                    styles.key,
                    short && styles.keyShort,
                    { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 },
                  ]}
                >
                  {key === "delete" ? (
                    <Icon name="backspace" size={28} />
                  ) : (
                    <Txt size="screenHeading" weight="heading">
                      {key}
                    </Txt>
                  )}
                </Pressable>
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { gap: spacing.l },
  boxes: { flexDirection: "row", justifyContent: "center", gap: spacing.s },
  box: {
    width: 44,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
  },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.textInk },
  keys: { gap: spacing.s },
  row: { flexDirection: "row", gap: spacing.s },
  key: {
    flex: 1,
    minHeight: touchTarget.child,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
  },
  keyShort: { minHeight: touchTarget.minimum },
  blank: { flex: 1 },
});

/** A large round control: its icon is the label, with words for assistive tech. */
import { colors } from "@littleloop/ui-tokens";
import { Pressable, type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import { Icon, type IconName } from "./Icon.tsx";

export function RoundButton({
  icon,
  label,
  onPress,
  size = 60,
  style,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      role="button"
      aria-label={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { width: size, height: size, borderRadius: size / 2, opacity: pressed ? 0.8 : 1 },
        style,
      ]}
    >
      <Icon name={icon} size={Math.round(size * 0.46)} color={colors.textInk} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceCream,
    // Readable over any picture.
    borderWidth: 2,
    borderColor: "#47203F40",
    boxShadow: "0 2px 8px rgba(34, 24, 39, 0.25)",
  },
});

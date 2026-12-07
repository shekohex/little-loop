import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet } from "react-native";
import { Txt } from "./Txt.tsx";

const looks = {
  primary: { surface: colors.brandPlum, border: colors.brandPlum, ink: colors.onPlum },
  outline: { surface: "transparent", border: colors.brandPlum, ink: colors.brandPlum },
  mint: { surface: colors.brandMint, border: colors.brandMint, ink: colors.onMintAndButter },
  quiet: { surface: "transparent", border: "transparent", ink: colors.brandPlum },
} as const;

export function Button({
  label,
  onPress,
  look = "primary",
  icon,
  busy = false,
  disabled = false,
}: {
  label: ReactNode;
  onPress: () => void;
  look?: keyof typeof looks;
  /** Drawn in the label's colour. */
  icon?: (color: string) => ReactNode;
  busy?: boolean;
  disabled?: boolean;
}) {
  const { surface, border, ink } = looks[look];
  return (
    <Pressable
      role="button"
      disabled={busy || disabled}
      aria-disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        look === "quiet" && styles.quiet,
        { backgroundColor: surface, borderColor: border },
        { opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
      ]}
    >
      {busy ? <ActivityIndicator color={ink} /> : icon?.(ink)}
      <Txt size={look === "quiet" ? "body" : "childLabel"} weight="label" color={ink}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.m,
    paddingHorizontal: spacing.l,
    borderRadius: radii.card,
    borderWidth: 2,
  },
  quiet: { minHeight: touchTarget.minimum },
});

/**
 * One choice on the first-run screen (and in Settings): a picture, what it is,
 * and a line on what it means. A choice that does not exist yet is shown but
 * cannot be pressed, and says so in words as well as by being dimmed.
 */
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { art } from "../media/artwork.ts";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

export function ModeCard({
  picture,
  title,
  detail,
  tag,
  selected = false,
  disabled = false,
  busy = false,
  onPress,
}: {
  /** The illustration's file name. */
  picture: string;
  title: ReactNode;
  detail: ReactNode;
  /** A short label above the title: "Recommended", "Coming soon", "In use". */
  tag?: ReactNode;
  selected?: boolean;
  disabled?: boolean;
  busy?: boolean;
  onPress?: () => void;
}) {
  const { isRtl } = useLocale();
  const off = disabled || busy;
  return (
    <Pressable
      role="button"
      disabled={off || !onPress}
      aria-disabled={disabled}
      aria-selected={selected}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        selected && styles.selected,
        disabled && styles.disabled,
        { opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Image
        source={art(picture)}
        style={[styles.picture, disabled && styles.dim]}
        contentFit="contain"
        alt=""
      />
      <View style={styles.text}>
        {tag && (
          <View style={[styles.tag, disabled && styles.tagOff]}>
            <Txt size="supporting" weight="label">
              {tag}
            </Txt>
          </View>
        )}
        <Txt weight="heading" role="heading">
          {title}
        </Txt>
        <Txt size="supporting">{detail}</Txt>
      </View>
      {!disabled && onPress && (
        <Icon name={isRtl ? "chevronLeft" : "chevronRight"} size={20} color={colors.brandPlum} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    borderWidth: 2,
    borderColor: "#22182720",
    backgroundColor: "#FFFFFF",
  },
  selected: { borderColor: colors.brandPlum },
  disabled: { backgroundColor: "transparent", borderStyle: "dashed" },
  picture: { width: 64, height: 58 },
  dim: { opacity: 0.45 },
  text: { flex: 1, gap: 2 },
  tag: {
    alignSelf: "flex-start",
    paddingHorizontal: spacing.m,
    paddingVertical: 2,
    borderRadius: radii.card,
    backgroundColor: colors.brandButter,
  },
  tagOff: { backgroundColor: colors.surfaceSand },
});

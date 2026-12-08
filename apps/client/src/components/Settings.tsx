/** Screen 13's cards: a heading with its rows. */
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { Icon, type IconName } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

export function SettingsCard({
  icon,
  title,
  detail,
  children,
}: {
  icon: IconName;
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Icon name={icon} size={28} />
        <View style={styles.grow}>
          <Txt size="childLabel" weight="heading" role="heading">
            {title}
          </Txt>
          {detail && <Txt size="supporting">{detail}</Txt>}
        </View>
      </View>
      {children}
    </View>
  );
}

export function SettingRow({
  label,
  value,
  onPress,
  danger = false,
}: {
  label: ReactNode;
  value?: ReactNode;
  onPress: () => void;
  /** Takes something away; said in words too, never by colour alone. */
  danger?: boolean;
}) {
  const { isRtl } = useLocale();
  const color = danger ? colors.alertCoral : colors.textInk;
  return (
    <Pressable
      role="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
    >
      <Txt weight="label" color={color} style={styles.grow}>
        {label}
      </Txt>
      {value !== undefined && (
        <Txt weight="label" numberOfLines={1}>
          {value}
        </Txt>
      )}
      <Icon name={isRtl ? "chevronLeft" : "chevronRight"} size={20} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.s,
    padding: spacing.m,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182718",
  },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  grow: { flex: 1 },
  row: {
    minHeight: touchTarget.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: "#22182718",
  },
});

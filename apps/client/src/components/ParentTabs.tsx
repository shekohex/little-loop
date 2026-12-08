import { useLingui } from "@lingui/react/macro";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

/** The parent's bottom navigation. */
export function ParentTabs({ current }: { current: "home" | "library" | "albums" | "settings" }) {
  const { t } = useLingui();
  const router = useRouter();
  const tabs = [
    { key: "home", icon: "house", label: t`Home`, href: "/parent" },
    { key: "library", icon: "library", label: t`Library`, href: "/library" },
    { key: "albums", icon: "folders", label: t`Albums`, href: "/collections" },
    { key: "settings", icon: "settings", label: t`Settings`, href: "/settings" },
  ] as const;

  return (
    <View style={styles.bar} role="tablist">
      {tabs.map((tab) => (
        <Pressable
          key={tab.key}
          role="tab"
          aria-selected={tab.key === current}
          onPress={() => router.replace(tab.href)}
          style={[styles.tab, tab.key === current && styles.selected]}
        >
          <Icon name={tab.icon} />
          <Txt size="supporting" weight="label">
            {tab.label}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: spacing.s,
    paddingHorizontal: spacing.s,
    borderTopWidth: 1,
    borderTopColor: "#22182714",
  },
  tab: {
    minWidth: 72,
    minHeight: touchTarget.minimum,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.s,
    borderRadius: radii.card,
  },
  selected: { backgroundColor: colors.brandMint },
});

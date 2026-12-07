import { useLingui } from "@lingui/react/macro";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { StyleSheet, View } from "react-native";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

/** The child's bottom navigation. Only Home exists so far. */
export function TabBar() {
  const { t } = useLingui();
  const tabs = [
    { icon: "house", label: t`Home`, selected: true },
    { icon: "folders", label: t`Albums`, selected: false },
    { icon: "userRound", label: t`Kids`, selected: false },
  ] as const;

  return (
    <View style={styles.bar} role="tablist">
      {tabs.map((tab) => (
        <View
          key={tab.icon}
          role="tab"
          aria-selected={tab.selected}
          aria-disabled={!tab.selected}
          style={[styles.tab, tab.selected && styles.selected]}
        >
          <Icon name={tab.icon} />
          <Txt size="supporting" weight="label" audience="child">
            {tab.label}
          </Txt>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: spacing.s,
    paddingHorizontal: spacing.l,
    borderTopWidth: 1,
    borderTopColor: "#22182714",
  },
  tab: {
    minWidth: 76,
    minHeight: touchTarget.child,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.m,
    borderRadius: radii.card,
  },
  selected: { backgroundColor: colors.brandMint },
});

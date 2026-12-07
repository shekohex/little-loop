import { Trans } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { StyleSheet, View } from "react-native";
import { Txt } from "./Txt.tsx";

export function GrownUpsBadge() {
  return (
    <View style={styles.badge}>
      <Txt size="supporting" weight="label">
        <Trans>For grown-ups</Trans>
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "center",
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.xs,
    borderRadius: radii.card,
    backgroundColor: colors.brandButter,
  },
});

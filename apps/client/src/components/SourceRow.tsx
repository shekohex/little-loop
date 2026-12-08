import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { StyleSheet, View } from "react-native";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

/** The link in question. Its query string is not shown. */
export function SourceRow({ url }: { url: string }) {
  const shown = url.replace(/^https?:\/\/(www\.)?/, "");
  return (
    <View style={styles.row}>
      <Icon name="link" />
      {/* An address reads left to right in either language. */}
      <Txt weight="label" numberOfLines={1} style={styles.address}>
        {`⁦${shown}⁩`}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
  },
  address: { flex: 1 },
});

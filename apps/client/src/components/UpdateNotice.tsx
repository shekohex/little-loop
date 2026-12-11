/**
 * On the parent's screens only: a newer version is ready and starting the app
 * again brings it in. Child mode never renders this.
 */
import { Trans } from "@lingui/react/macro";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Pressable, StyleSheet, View } from "react-native";
import { useNewVersion } from "../update/useNewVersion";
import { useSending } from "../upload/sending.ts";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

export function UpdateNotice() {
  const { ready, apply } = useNewVersion();
  const sending = useSending();
  if (!ready) return null;

  return (
    <Pressable role="button" style={styles.notice} disabled={sending} onPress={apply}>
      <Icon name="replay" />
      <View style={styles.text}>
        <Txt weight="label">
          <Trans>Restart to update</Trans>
        </Txt>
        <Txt size="supporting">
          {sending ? (
            <Trans>You can do this once your videos are sent.</Trans>
          ) : (
            <Trans>A new version has been downloaded.</Trans>
          )}
        </Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  notice: {
    minHeight: touchTarget.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceLavender,
  },
  text: { flex: 1 },
});

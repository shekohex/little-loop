/**
 * Says, on the parent's screens, that several videos are still being added or
 * that some of them need a hand. Nothing when there is nothing to say.
 */
import { Plural } from "@lingui/react/macro";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useMember } from "../account/Guard.tsx";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { useBatch } from "../upload/batch.ts";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

export function AddingNotice() {
  const router = useRouter();
  const { household } = useMember();
  const { isRtl } = useLocale();
  const items = useBatch().items.filter((item) => item.householdId === household?.id);
  const stuck = items.filter((item) => item.state === "failed" || item.state === "locked").length;
  const going =
    items.filter((item) => item.state !== "done" && item.state !== "skipped").length - stuck;
  if (going === 0 && stuck === 0) return null;

  return (
    <Pressable role="button" style={styles.notice} onPress={() => router.push("/adding")}>
      <Icon name={stuck > 0 ? "alert" : "upload"} />
      <View style={styles.text}>
        {going > 0 && (
          <Txt weight="label">
            <Plural value={going} one="Adding # video" other="Adding # videos" />
          </Txt>
        )}
        {stuck > 0 && (
          <Txt weight="label">
            <Plural value={stuck} one="# video wasn't added" other="# videos weren't added" />
          </Txt>
        )}
      </View>
      <Icon name={isRtl ? "chevronLeft" : "chevronRight"} />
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

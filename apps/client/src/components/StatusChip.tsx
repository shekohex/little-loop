import type { VideoStatus } from "@littleloop/shared";
import { colors, spacing } from "@littleloop/ui-tokens";
import { StyleSheet, View } from "react-native";
import { Txt } from "./Txt.tsx";
import { useStatusName } from "./words.ts";

const looks: Record<VideoStatus, { surface: string; ink: string }> = {
  uploading: { surface: colors.surfaceLavender, ink: colors.textInk },
  processing: { surface: colors.surfaceLavender, ink: colors.textInk },
  draft: { surface: colors.brandButter, ink: colors.onMintAndButter },
  published: { surface: colors.brandMint, ink: colors.onMintAndButter },
  hidden: { surface: colors.surfaceSand, ink: colors.textInk },
  failed: { surface: "#C44C5526", ink: "#8C2F37" },
};

export function StatusChip({ status }: { status: VideoStatus }) {
  const name = useStatusName();
  const look = looks[status];
  return (
    <View style={[styles.chip, { backgroundColor: look.surface }]}>
      <Txt size="supporting" weight="label" color={look.ink}>
        {name(status)}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { alignSelf: "flex-start", paddingHorizontal: spacing.m, borderRadius: 999 },
});

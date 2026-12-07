import { Trans } from "@lingui/react/macro";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Link } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Screen } from "./Screen.tsx";
import { Txt } from "./Txt.tsx";

/** A route that exists so navigation has somewhere to go. */
export function Placeholder({ title }: { title: ReactNode }) {
  return (
    <Screen>
      <View style={styles.body}>
        <Txt size="screenHeading" weight="heading">
          {title}
        </Txt>
        <Txt>
          <Trans>This part of LittleLoop is not built yet.</Trans>
        </Txt>
        <Link href="/albums" style={styles.link}>
          <Txt weight="label" color={colors.onPlum}>
            <Trans>Back to albums</Trans>
          </Txt>
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.l,
    padding: spacing.xl,
  },
  link: {
    minHeight: touchTarget.minimum,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.m,
    borderRadius: radii.control,
    backgroundColor: colors.brandPlum,
  },
});

import { Trans, useLingui } from "@lingui/react/macro";
import { colors, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { art } from "../media/artwork.ts";
import { SkeletonRows } from "../motion/Skeleton.tsx";
import { Sprite } from "../sprites/Sprite.tsx";
import { Button } from "./Button.tsx";
import { DefaultServer } from "./DefaultServer";
import { LeaveServer } from "./LeaveServer";
import { Screen } from "./Screen.tsx";
import { Txt } from "./Txt.tsx";

export function Loading() {
  const { t } = useLingui();
  return (
    <Screen>
      <View style={styles.centre} role="progressbar" aria-label={t`Loading`}>
        <Sprite slot="loading" size={120} />
        <SkeletonRows />
      </View>
    </Screen>
  );
}

export function Unreachable({ onRetry, leave }: { onRetry: () => void; leave?: boolean }) {
  return (
    <Screen>
      <View style={styles.centre}>
        <Sprite slot="offline" size={180} />
        <Txt role="alert" size="childLabel" style={styles.text}>
          <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
        </Txt>
        <Button label={<Trans>Try again</Trans>} onPress={onRetry} />
        <DefaultServer />
        {leave && <LeaveServer />}
      </View>
    </Screen>
  );
}

/** Signed in, but this page belongs to the server administrator. */
export function NotAllowed() {
  const router = useRouter();
  return (
    <Screen>
      <View style={styles.centre}>
        <Image source={art("admin-locked")} style={styles.art} contentFit="contain" alt="" />
        <Txt size="screenHeading" weight="heading" role="heading" style={styles.text}>
          <Trans>You can't open this page</Trans>
        </Txt>
        <Txt role="alert" style={styles.text}>
          <Trans>The server dashboard is only for the server administrator.</Trans>
        </Txt>
        <Button label={<Trans>Go back</Trans>} onPress={() => router.replace("/")} />
      </View>
    </Screen>
  );
}

/** A problem the adult can act on, said next to what caused it. */
export function Problem({ children }: { children: ReactNode }) {
  return (
    <Txt role="alert" weight="label" color={colors.alertCoral} style={styles.text}>
      {children}
    </Txt>
  );
}

const styles = StyleSheet.create({
  centre: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.l,
    padding: spacing.xl,
  },
  text: { textAlign: "center" },
  art: { width: 180, height: 160 },
});

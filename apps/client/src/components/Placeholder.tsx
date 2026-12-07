import { Trans } from "@lingui/react/macro";
import { spacing } from "@littleloop/ui-tokens";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "./Button.tsx";
import { Screen } from "./Screen.tsx";
import { Txt } from "./Txt.tsx";

/** A parent or admin route that exists so navigation has somewhere to go. */
export function Placeholder({ title }: { title: ReactNode }) {
  const router = useRouter();
  return (
    <Screen>
      <View style={styles.body}>
        <Txt size="screenHeading" weight="heading" role="heading">
          {title}
        </Txt>
        <Txt style={styles.text}>
          <Trans>This part of LittleLoop is not built yet.</Trans>
        </Txt>
        <Button label={<Trans>Back to library</Trans>} onPress={() => router.replace("/parent")} />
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
  text: { textAlign: "center" },
});

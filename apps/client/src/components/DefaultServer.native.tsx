/**
 * The way out when another server was chosen and does not work: from the screens
 * seen without an account, back to the one the app shipped with.
 */
import { Trans } from "@lingui/react/macro";
import { spacing } from "@littleloop/ui-tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { defaultOrigin, serverOrigin } from "../auth/origin.native";
import { switchServer } from "../server/switch.native";
import { Button } from "./Button.tsx";
import { Txt } from "./Txt.tsx";

export function DefaultServer() {
  const [busy, setBusy] = useState(false);
  if (serverOrigin === defaultOrigin) return null;
  return (
    <View style={styles.box}>
      <Txt size="supporting" style={styles.centred}>
        <Trans>Using the server {serverOrigin}</Trans>
      </Txt>
      <Button
        look="quiet"
        label={<Trans>Use the default server</Trans>}
        busy={busy}
        onPress={() => {
          setBusy(true);
          void switchServer(defaultOrigin);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs },
  centred: { textAlign: "center" },
});

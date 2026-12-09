/**
 * The way out when another server was chosen and does not work: from the screens
 * seen without an account, back to the one the app shipped with.
 */
import { Trans } from "@lingui/react/macro";
import { spacing } from "@littleloop/ui-tokens";
import { useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { useBackend } from "../backend/BackendProvider.tsx";
import { switchServer } from "../server/switch.native";
import { Button } from "./Button.tsx";
import { passedGrownUpGate, passGrownUpGate } from "./GrownUpGate.tsx";
import { GrownUpQuestion } from "./GrownUpQuestion.tsx";
import { Txt } from "./Txt.tsx";

export function DefaultServer() {
  const backend = useBackend();
  const { origin: serverOrigin, defaultOrigin } = backend.server;
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  // The store build has no default to go back to.
  if (serverOrigin === defaultOrigin || !defaultOrigin) return null;
  // Changing the server address wipes this device's PIN and sign-in, so it is a
  // grown-up's: the question stands in for the PIN, which these screens cannot ask.
  if (asking) {
    return (
      <Modal visible animationType="slide" onRequestClose={() => setAsking(false)}>
        <GrownUpQuestion
          onBack={() => setAsking(false)}
          reason={<Trans>Answer this to change the server. This part is for grown-ups.</Trans>}
          onPass={() => {
            passGrownUpGate();
            setAsking(false);
            setBusy(true);
            void switchServer(backend, defaultOrigin);
          }}
        />
      </Modal>
    );
  }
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
          if (!passedGrownUpGate()) return setAsking(true);
          setBusy(true);
          void switchServer(backend, defaultOrigin);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs },
  centred: { textAlign: "center" },
});

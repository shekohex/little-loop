/**
 * Screen 25, Android only. Another server is checked before anything changes,
 * and switching carries nothing across. The web app stays with the server that
 * served it.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { radii, spacing } from "@littleloop/ui-tokens";
import { Redirect } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useBackend } from "../../backend/BackendProvider.tsx";
import type { ServerCheck } from "../../backend/types.ts";
import { Button } from "../../components/Button.tsx";
import { Dialog } from "../../components/Dialog.tsx";
import { Field } from "../../components/Field.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Page } from "../../components/Page.tsx";
import { Problem } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { useBack } from "../../media/useLoad.ts";
import { switchServer } from "../../server/switch";

function ServerAddress() {
  const { t } = useLingui();
  const backend = useBackend();
  const { origin: serverOrigin, defaultOrigin } = backend.server;
  const back = useBack("/settings");
  const [typed, setTyped] = useState("");
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<ServerCheck | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);

  const check = async () => {
    setChecking(true);
    setResult(await backend.server.check(typed));
    setChecking(false);
  };

  return (
    <Page title={<Trans>Server</Trans>} onBack={back}>
      <View style={styles.current}>
        <Icon name="database" size={28} />
        <View style={styles.grow}>
          <Txt weight="heading">
            {serverOrigin === defaultOrigin ? (
              <Trans>Using the default server</Trans>
            ) : (
              <Trans>Using another server</Trans>
            )}
          </Txt>
          <Txt size="supporting">{serverOrigin}</Txt>
        </View>
      </View>

      <Field
        label={t`HTTPS address`}
        value={typed}
        onChange={(value) => {
          setTyped(value);
          setResult(null);
        }}
        maxLength={200}
        language="en"
      />
      <Button
        label={<Trans>Check connection</Trans>}
        icon={(color) => <Icon name="wifi" color={color} />}
        busy={checking}
        disabled={!typed.trim()}
        onPress={check}
      />
      {result &&
        (result.ok ? (
          <>
            <Txt role="status" weight="label" style={styles.centred}>
              <Trans>A LittleLoop server answered.</Trans>
            </Txt>
            <Button
              look="mint"
              label={<Trans>Switch to this server</Trans>}
              onPress={() => setTarget(result.origin)}
            />
          </>
        ) : (
          <Problem>
            {result.reason === "address" ? (
              <Trans>Type an address that starts with https://</Trans>
            ) : result.reason === "unreachable" ? (
              <Trans>Nothing answered at that address.</Trans>
            ) : result.reason === "other" ? (
              <Trans>That address is not a LittleLoop server.</Trans>
            ) : (
              <Trans>That server needs a different version of this app.</Trans>
            )}
          </Problem>
        ))}
      <Button
        look="outline"
        label={<Trans>Reset to default</Trans>}
        icon={(color) => <Icon name="replay" color={color} />}
        disabled={serverOrigin === defaultOrigin}
        onPress={() => setTarget(defaultOrigin)}
      />
      <View style={styles.warning}>
        <Icon name="warning" />
        <Txt weight="label" style={styles.grow}>
          <Trans>Switching the server means signing in or pairing again.</Trans>
        </Txt>
      </View>

      {target && (
        <Dialog title={t`Switch server?`} onDismiss={() => setTarget(null)}>
          <Txt>{target}</Txt>
          <Txt>
            <Trans>
              This device signs out, and its PIN and downloads are removed. Nothing is moved to the
              other server.
            </Trans>
          </Txt>
          <Button
            label={<Trans>Switch</Trans>}
            busy={switching}
            onPress={() => {
              setSwitching(true);
              void switchServer(backend, target);
            }}
          />
          <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={() => setTarget(null)} />
        </Dialog>
      )}
    </Page>
  );
}

export default function Server() {
  const { customServer } = useBackend().capabilities;
  return customServer ? <ServerAddress /> : <Redirect href="/settings" />;
}

const styles = StyleSheet.create({
  current: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.l,
    borderRadius: radii.card,
    backgroundColor: "#A5F3D344",
  },
  warning: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.l,
    borderRadius: radii.card,
    backgroundColor: "#FFE58A66",
  },
  grow: { flex: 1 },
  centred: { textAlign: "center" },
});

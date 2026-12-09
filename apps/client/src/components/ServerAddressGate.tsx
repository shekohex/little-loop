/**
 * Store build, Self-hosted: before this install talks to any server, a grown-up
 * types the address of their own (HTTPS) and it is checked. There is no server of
 * the publisher's to fall back on: until an address is stored nothing is sent
 * anywhere (`backend/remote/auth/origin.native.ts`).
 *
 * It names what will be sent there, in words, before the first request, as the
 * Data safety answer for this mode depends on that being clear.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { radii, spacing } from "@littleloop/ui-tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useBackend } from "../backend/BackendProvider.tsx";
import { leaveLanMode } from "../backend/mode";
import type { ServerCheck } from "../backend/types.ts";
import { setupPath } from "../child/setupPath.ts";
import { Button } from "./Button.tsx";
import { Field } from "./Field.tsx";
import { GrownUpGate } from "./GrownUpGate.tsx";
import { Icon } from "./Icon.tsx";
import { Page } from "./Page.tsx";
import { Problem } from "./Status.tsx";
import { Txt } from "./Txt.tsx";

/** Back to the first question, forgetting what the server was wanted for. */
const back = () => void setupPath.clear().then(leaveLanMode);

function Form() {
  const { t } = useLingui();
  const { server } = useBackend();
  const [typed, setTyped] = useState("");
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<ServerCheck | null>(null);

  return (
    <Page
      title={<Trans>Your own server</Trans>}
      footer={
        <>
          {result &&
            (result.ok ? (
              <>
                <Txt role="status" weight="label" style={styles.centred}>
                  <Trans>A LittleLoop server answered.</Trans>
                </Txt>
                <Button
                  look="mint"
                  label={<Trans>Use this server</Trans>}
                  busy={saving}
                  onPress={() => {
                    setSaving(true);
                    void server.use(result.origin);
                  }}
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
            label={<Trans>Check connection</Trans>}
            icon={(color) => <Icon name="wifi" color={color} />}
            busy={checking}
            disabled={!typed.trim() || saving}
            onPress={async () => {
              setChecking(true);
              setResult(await server.check(typed));
              setChecking(false);
            }}
          />
          <Button look="quiet" label={<Trans>Back</Trans>} disabled={saving} onPress={back} />
        </>
      }
    >
      <Txt>
        <Trans>
          Type the address of a LittleLoop server that you or your family run. Your videos, albums
          and sign-in details are sent to it, and whoever runs it can read them.
        </Trans>
      </Txt>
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
      <View style={styles.note}>
        <Icon name="warning" />
        <Txt weight="label" style={styles.grow}>
          <Trans>
            LittleLoop has no server of its own to use. Nothing is sent until you do this.
          </Trans>
        </Txt>
      </View>
    </Page>
  );
}

/** The grown-up question first, then the address. */
export function ServerAddressGate() {
  return (
    <GrownUpGate onBack={back}>
      <Form />
    </GrownUpGate>
  );
}

const styles = StyleSheet.create({
  note: {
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

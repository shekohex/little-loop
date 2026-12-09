/**
 * Pair this phone with a child's device: scan the QR code its grown-up settings
 * show, or paste the same code as text where a camera is awkward. Used first,
 * before any device is paired (the Welcome screen leads here), and again from
 * the list of devices to add another. The camera is asked for only here.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useAccount } from "../account/AccountProvider.tsx";
import { useBackend } from "../backend/BackendProvider.tsx";
import { Requires } from "../backend/Requires.tsx";
import type { PairingFailure } from "../backend/types.ts";
import { Button } from "../components/Button.tsx";
import { GrownUpGate } from "../components/GrownUpGate.tsx";
import { Icon } from "../components/Icon.tsx";
import { Illustrated } from "../components/Illustrated.tsx";
import { Page } from "../components/Page.tsx";
import { Problem } from "../components/Status.tsx";
import { Txt } from "../components/Txt.tsx";

const failures: ReadonlyArray<PairingFailure> = [
  "invalid-code",
  "expired",
  "unreachable",
  "wrong-device",
  "other",
];

const failureOf = (error: unknown): PairingFailure => {
  const message = error instanceof Error ? error.message : "";
  return failures.find((failure) => failure === message) ?? "other";
};

function Pair() {
  const { t } = useLingui();
  const router = useRouter();
  const { lan } = useBackend();
  const { account, refresh, unlocked } = useAccount();
  const [how, setHow] = useState<"scan" | "paste" | null>(null);
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PairingFailure | null>(null);
  const [permission, askPermission] = useCameraPermissions();
  const handled = useRef(false);

  // Finding the device on the network helps pairing along, so browse while this is open.
  useEffect(() => lan?.watch(), [lan]);

  // A grown-up already set up here must be unlocked to add another device.
  if (account.status === "member" && !unlocked) return <Redirect href="/unlock" />;
  if (!lan) return null;

  const adding = account.status === "member";
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const pair = async (code: string) => {
    setBusy(true);
    setFailure(null);
    try {
      await lan.pair(code, t`Parent's phone`);
      await refresh();
      router.replace(adding ? "/lan-devices" : "/");
    } catch (error) {
      setFailure(failureOf(error));
      setBusy(false);
      handled.current = false;
    }
  };

  const problem =
    failure === "invalid-code" ? (
      <Trans>That isn't a LittleLoop pairing code. Scan the code on your child's device.</Trans>
    ) : failure === "expired" ? (
      <Trans>The code was used or has expired. Show a new one on your child's device.</Trans>
    ) : failure === "unreachable" ? (
      <Trans>
        We couldn't reach your child's device. Make sure both phones are on the same Wi-Fi and that
        the setting is on.
      </Trans>
    ) : failure === "wrong-device" ? (
      <Trans>This isn't the device that showed the code. Nothing was paired.</Trans>
    ) : failure === "other" ? (
      <Trans>Pairing didn't finish. Please try again.</Trans>
    ) : null;

  return (
    <Page
      title={<Trans>Manage my child's device</Trans>}
      onBack={back}
      footer={
        <>
          {problem && <Problem>{problem}</Problem>}
          {how === "paste" && (
            <Button
              label={<Trans>Pair</Trans>}
              icon={(color) => <Icon name="link" color={color} />}
              busy={busy}
              disabled={pasted.trim().length === 0}
              onPress={() => pair(pasted)}
            />
          )}
          {how !== null && (
            <Button
              look="quiet"
              label={<Trans>Back</Trans>}
              onPress={() => setHow(null)}
              disabled={busy}
            />
          )}
        </>
      }
    >
      {how === null && (
        <>
          <Illustrated
            picture="paired-devices"
            title={<Trans>Pair with your child's device</Trans>}
            detail={
              <Trans>
                On your child's device open Settings, "Parent's phone", turn it on and show a
                pairing code. Both phones need to be on the same Wi-Fi.
              </Trans>
            }
          />
          <Button
            label={<Trans>Scan the QR code</Trans>}
            icon={(color) => <Icon name="smartphone" color={color} />}
            onPress={async () => {
              if (!permission?.granted) {
                const result = await askPermission();
                if (!result.granted) {
                  setHow("paste");
                  return;
                }
              }
              setHow("scan");
            }}
          />
          <Button
            look="outline"
            label={<Trans>Paste the code instead</Trans>}
            icon={(color) => <Icon name="link" color={color} />}
            onPress={() => setHow("paste")}
          />
        </>
      )}

      {how === "scan" && (
        <View style={styles.camera}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={({ data }) => {
              if (handled.current || busy) return;
              handled.current = true;
              void pair(data);
            }}
          />
        </View>
      )}
      {how === "scan" && (
        <Txt style={styles.centred}>
          {busy ? (
            <Trans>Pairing…</Trans>
          ) : (
            <Trans>Point the camera at the code on your child's device.</Trans>
          )}
        </Txt>
      )}

      {how === "paste" && (
        <View style={styles.paste}>
          {permission && !permission.granted && !permission.canAskAgain && (
            <Txt size="supporting">
              <Trans>Camera access is off, so paste the code instead.</Trans>
            </Txt>
          )}
          <Txt weight="label">
            <Trans>Pairing code</Trans>
          </Txt>
          <TextInput
            value={pasted}
            onChangeText={setPasted}
            aria-label={t`Pairing code`}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            style={styles.input}
          />
        </View>
      )}
    </Page>
  );
}

export default function LanPair() {
  const router = useRouter();
  const { account } = useAccount();
  return (
    <Requires capability="lanRemote">
      {/* Adding another device is behind the PIN (Pair checks); the first one, before any
          PIN exists, is behind the grown-up question. */}
      {account.status === "member" ? (
        <Pair />
      ) : (
        <GrownUpGate onBack={() => router.replace("/")}>
          <Pair />
        </GrownUpGate>
      )}
    </Requires>
  );
}

const styles = StyleSheet.create({
  camera: {
    height: 320,
    overflow: "hidden",
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  centred: { textAlign: "center" },
  paste: { gap: spacing.s },
  input: {
    minHeight: 120,
    padding: spacing.m,
    borderWidth: 1.5,
    borderColor: "#22182740",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceCream,
    color: colors.textInk,
    fontFamily: "monospace",
    textAlignVertical: "top",
    writingDirection: "ltr",
  },
});

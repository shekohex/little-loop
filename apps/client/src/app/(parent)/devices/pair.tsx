/**
 * The code a child's device needs, as digits and as a QR code. It works once and
 * for five minutes; asking again replaces it.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import type { PairingCode } from "@littleloop/shared";
import { colors, fontSize, fonts, radii, spacing } from "@littleloop/ui-tokens";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useMember } from "../../../account/Guard.tsx";
import { api } from "../../../api";
import { serverOrigin } from "../../../auth/origin";
import { Button } from "../../../components/Button.tsx";
import { Illustrated } from "../../../components/Illustrated.tsx";
import { Page } from "../../../components/Page.tsx";
import { Qr } from "../../../components/Qr.tsx";
import { Loading, Unreachable } from "../../../components/Status.tsx";
import { Txt } from "../../../components/Txt.tsx";
import { useBack } from "../../../media/useLoad.ts";
import { Celebration } from "../../../motion/Celebration.tsx";
import { Pulse } from "../../../motion/Pulse.tsx";
import { useSecondsUntil } from "../../../pin/useSecondsUntil.ts";
import { Sprite } from "../../../sprites/Sprite.tsx";

interface Waiting extends PairingCode {
  readonly expiresAt: number;
  /** The devices there were, so a new one is noticed. */
  readonly before: ReadonlySet<string>;
}

export default function PairADevice() {
  const { t } = useLingui();
  const router = useRouter();
  const back = useBack("/settings");
  const { member } = useMember();
  const householdId = member.householdId ?? "";
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [paired, setPaired] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const left = useSecondsUntil(waiting?.expiresAt ?? 0);

  const make = useCallback(async () => {
    latest.current += 1;
    const turn = latest.current;
    setFailed(false);
    setPaired(null);
    setWaiting(null);
    try {
      const devices = await api.devices(householdId);
      const code = await api.pairingCode(householdId);
      if (turn !== latest.current) return;
      setWaiting({
        ...code,
        expiresAt: Date.now() + code.expiresInSeconds * 1000,
        before: new Set(devices.map((device) => device.id)),
      });
    } catch {
      if (turn === latest.current) setFailed(true);
    }
  }, [householdId]);

  useFocusEffect(
    useCallback(() => {
      void make();
    }, [make]),
  );

  // Notice the new device while the code is being shown.
  useFocusEffect(
    useCallback(() => {
      if (!waiting) return;
      const timer = setInterval(() => {
        void api.devices(householdId).then(
          (devices) => {
            const added = devices.find(
              (device) => device.kind === "paired" && !waiting.before.has(device.id),
            );
            if (!added) return;
            setPaired(added.name);
            setWaiting(null);
          },
          () => {},
        );
      }, 3000);
      return () => clearInterval(timer);
    }, [waiting, householdId]),
  );

  if (failed) return <Unreachable onRetry={make} />;
  if (paired !== null) {
    return (
      <Page title={<Trans>Pair a device</Trans>} onBack={back}>
        <Illustrated
          art={<Celebration slot="celebrate.hop" />}
          title={<Trans>{paired} is paired</Trans>}
          detail={<Trans>Choose its PIN on that device, then hand it over.</Trans>}
        >
          <Button label={<Trans>Done</Trans>} onPress={() => router.dismissTo("/devices")} />
        </Illustrated>
      </Page>
    );
  }
  if (!waiting) return <Loading />;

  const expired = left === 0;
  const { code } = waiting;
  // Isolated left to right: in Arabic the two halves would otherwise swap.
  const digits = `\u2066${code.slice(0, 4)} ${code.slice(4)}\u2069`;
  const time = `⁦${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}⁩`;

  return (
    <Page
      title={<Trans>Pair a device</Trans>}
      onBack={back}
      footer={<Button look="outline" label={<Trans>New code</Trans>} onPress={make} />}
    >
      <Txt style={styles.centred}>
        <Trans>
          On your child's device, open LittleLoop and choose “This is a child's device”, then type
          this code.
        </Trans>
      </Txt>
      {expired ? (
        <Txt role="status" size="childLabel" weight="heading" style={styles.centred}>
          <Trans>This code has expired. Make a new one.</Trans>
        </Txt>
      ) : (
        <View style={styles.card}>
          <Text style={styles.code} aria-label={t`Pairing code`} selectable>
            {digits}
          </Text>
          <Pulse>
            <Qr text={`${serverOrigin}/pair?code=${code}`} size={208} label={t`Pairing QR code`} />
          </Pulse>
          <Sprite slot="pairing.waiting" size={96} />
          <Txt size="supporting" style={styles.centred}>
            <Trans>Or scan with the device's camera.</Trans>
          </Txt>
          <Txt role="timer" weight="label">
            <Trans>Works once, for {time}</Trans>
          </Txt>
        </View>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
  card: {
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.l,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  code: {
    fontFamily: fonts.latin.heading,
    fontSize: fontSize.screenHeading * 1.6,
    letterSpacing: 4,
    writingDirection: "ltr",
    color: colors.textInk,
  },
});

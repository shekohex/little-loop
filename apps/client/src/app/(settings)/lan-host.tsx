/**
 * Screen: let a parent's phone on the home Wi-Fi manage this device. Behind the
 * PIN like the rest of settings. The switch starts the service (a quiet ongoing
 * notification keeps it alive); a pairing code, which works once and for ten
 * minutes, is a QR code and a text for the phone to scan or paste; and every
 * paired phone is listed with a way to remove it.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { groupFingerprint } from "@littleloop/shared/lan";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useEffect, useEffectEvent, useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { Requires } from "../../backend/Requires.tsx";
import { setupPath } from "../../child/setupPath.ts";
import { Button } from "../../components/Button.tsx";
import { Dialog } from "../../components/Dialog.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Illustrated } from "../../components/Illustrated.tsx";
import { Page } from "../../components/Page.tsx";
import { Qr } from "../../components/Qr.tsx";
import { Problem } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import type { Offer } from "../../lan/host/host";
import { useHostText, useLanHost } from "../../lan/host/Provider.tsx";
import { useLocale } from "../../locale/LocaleProvider.tsx";
import { date } from "../../media/format.ts";
import { useBack } from "../../media/useLoad.ts";

const useSecondsLeft = (until: number | null) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
};

function PairingCode({ offer }: { offer: Offer }) {
  const { t } = useLingui();
  const left = useSecondsLeft(offer.expiresAt);
  if (left === 0) {
    return (
      <Txt role="alert">
        <Trans>This code has expired. Show a new one.</Trans>
      </Txt>
    );
  }
  const minutes = Math.floor(left / 60);
  const seconds = String(left % 60).padStart(2, "0");
  return (
    <View style={styles.code}>
      <Qr text={offer.code} size={260} label={t`Pairing code`} />
      <Txt weight="label">
        <Trans>
          Works once. Expires in {minutes}:{seconds}
        </Trans>
      </Txt>
      <Txt size="supporting" style={styles.centred}>
        <Trans>
          On the parent's phone choose "Manage my child's device" and scan this code. The two phones
          must be on the same Wi-Fi.
        </Trans>
      </Txt>
      <Txt size="supporting" weight="label" style={styles.centred}>
        <Trans>Key fingerprint</Trans>
      </Txt>
      <Txt selectable style={styles.mono} aria-label={t`Key fingerprint`}>
        {groupFingerprint(offer.fingerprint, 8)}
      </Txt>
      <Txt size="supporting" weight="label" style={styles.centred}>
        <Trans>No camera? Copy this text and paste it on the parent's phone.</Trans>
      </Txt>
      <Txt selectable size="supporting" style={styles.mono} aria-label={t`Pairing text`}>
        {offer.code}
      </Txt>
    </View>
  );
}

function Content() {
  const { t } = useLingui();
  const { locale } = useLocale();
  const link = useLanHost();
  const text = useHostText();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"start" | null>(null);
  const [notified, setNotified] = useState(true);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    void link?.host.isEnabled().then(setEnabled);
  }, [link?.host]);
  const info = link?.snapshot.info ?? null;
  useEffect(() => {
    // Leaving the screen withdraws the offer: a code nobody is looking at must not stay valid.
    return () => link?.host.cancelOffer();
  }, [link?.host]);
  /** True when the service is on afterwards. */
  const toggle = async (on: boolean) => {
    if (!link) return false;
    let running = false;
    setBusy(true);
    setProblem(null);
    try {
      if (on) {
        setNotified(await link.host.askNotifications());
        await link.host.enable(text);
        running = true;
      } else {
        await link.host.disable();
        setOffer(null);
      }
      setEnabled(on);
    } catch {
      setProblem("start");
    }
    setBusy(false);
    return running;
  };

  // Arriving from setup, the grown-up has already asked for this: on, with a code showing.
  const arrive = useEffectEvent(async () => {
    if ((await setupPath.get()) !== "wifi") return;
    await setupPath.clear();
    if (link && (await toggle(true))) setOffer(link.host.newOffer(text.deviceName));
  });
  useEffect(() => void arrive(), []);

  if (!link) return null;
  const { host, snapshot } = link;

  return (
    <>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Txt weight="label">
            <Trans>Allow the parent's phone to manage this device</Trans>
          </Txt>
          <Txt size="supporting">
            <Trans>
              While this is on, a small notification shows and a phone you pair can add videos and
              change settings from the same Wi-Fi.
            </Trans>
          </Txt>
        </View>
        <Switch
          value={enabled === true}
          disabled={busy || enabled === null}
          onValueChange={(on) => void toggle(on)}
          aria-label={t`Allow the parent's phone to manage this device`}
          trackColor={{ true: colors.brandPlum }}
        />
      </View>
      {problem && (
        <Problem>
          <Trans>We couldn't turn it on. Check the Wi-Fi and try again.</Trans>
        </Problem>
      )}
      {enabled && !notified && (
        <Txt size="supporting">
          <Trans>
            Notifications are off, so you won't see the small notice. It works the same.
          </Trans>
        </Txt>
      )}
      {enabled && info && info.addresses.length === 0 && (
        <Problem>
          <Trans>No home Wi-Fi address found. Connect this device to your Wi-Fi.</Trans>
        </Problem>
      )}

      {enabled && info && (
        <View style={styles.section}>
          <Txt size="childLabel" weight="heading" role="heading">
            <Trans>Pair a phone</Trans>
          </Txt>
          {offer ? (
            <>
              <PairingCode offer={offer} />
              <Button
                look="quiet"
                label={<Trans>Hide the code</Trans>}
                onPress={() => {
                  host.cancelOffer();
                  setOffer(null);
                }}
              />
            </>
          ) : (
            <Button
              label={<Trans>Show a pairing code</Trans>}
              icon={(color) => <Icon name="smartphone" color={color} />}
              onPress={() => setOffer(host.newOffer(text.deviceName))}
            />
          )}
        </View>
      )}

      {enabled && (
        <View style={styles.section}>
          <Txt size="childLabel" weight="heading" role="heading">
            <Trans>Paired phones</Trans>
          </Txt>
          {snapshot.peers.length === 0 ? (
            <Txt>
              <Trans>No phone is paired yet.</Trans>
            </Txt>
          ) : (
            snapshot.peers.map((peer) => (
              <View key={peer.id} style={styles.peer}>
                <Icon name="smartphone" />
                <View style={styles.grow}>
                  <Txt weight="label">{peer.name}</Txt>
                  <Txt size="supporting">
                    <Trans>Paired {date(peer.pairedAt, locale)}</Trans>
                  </Txt>
                </View>
                <Pressable
                  role="button"
                  aria-label={t`Remove ${peer.name}`}
                  onPress={() => setRemoving({ id: peer.id, name: peer.name })}
                  style={styles.remove}
                >
                  <Txt weight="label" color={colors.alertCoral}>
                    <Trans>Remove</Trans>
                  </Txt>
                </Pressable>
              </View>
            ))
          )}
        </View>
      )}

      {removing && (
        <Dialog title={t`Remove ${removing.name}?`} onDismiss={() => setRemoving(null)}>
          <Txt>
            <Trans>
              That phone will no longer be able to manage this device. You can pair it again later.
            </Trans>
          </Txt>
          <Button
            label={<Trans>Remove phone</Trans>}
            onPress={() => {
              host.removePeer(removing.id);
              setRemoving(null);
            }}
          />
          <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={() => setRemoving(null)} />
        </Dialog>
      )}
    </>
  );
}

export default function LanHostScreen() {
  const back = useBack("/settings");
  return (
    <Requires capability="lanHost">
      <Page title={<Trans>Parent's phone</Trans>} onBack={back}>
        <Illustrated
          picture="paired-devices"
          title={<Trans>Manage this device from a phone</Trans>}
          detail={
            <Trans>
              A parent can add videos and change settings from their own phone, over your home
              Wi-Fi. Nothing leaves your network.
            </Trans>
          }
        />
        <Content />
      </Page>
    </Requires>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  grow: { flex: 1 },
  section: { gap: spacing.m },
  code: { alignItems: "center", gap: spacing.s },
  centred: { textAlign: "center" },
  mono: { textAlign: "center", fontFamily: "monospace", writingDirection: "ltr" },
  peer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  remove: { padding: spacing.s },
});

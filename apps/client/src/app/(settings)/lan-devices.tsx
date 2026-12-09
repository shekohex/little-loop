/**
 * The child devices this phone manages. One at a time is "the" device the
 * screens work on (the others are kept, with their own copy of the library and
 * their own outbox); choosing another restarts the app on it.
 */
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { Requires } from "../../backend/Requires.tsx";
import type { LanDevice } from "../../backend/types.ts";
import { Button } from "../../components/Button.tsx";
import { Dialog } from "../../components/Dialog.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Page } from "../../components/Page.tsx";
import { Txt } from "../../components/Txt.tsx";
import { useLanStatus } from "../../lan/useLanStatus.ts";
import { useBack } from "../../media/useLoad.ts";

function Row({
  device,
  active,
  onUse,
  onForget,
  onPairAgain,
  onClear,
}: {
  device: LanDevice;
  active: boolean;
  onUse: () => void;
  onForget: () => void;
  onPairAgain: () => void;
  onClear: () => void;
}) {
  return (
    <View style={[styles.card, active && styles.active]}>
      <View style={styles.head}>
        <Icon name="tablet" />
        <View style={styles.grow}>
          <Txt weight="heading">{device.name}</Txt>
          <Txt size="supporting">
            {device.problem ? (
              device.problem === "removed" ? (
                <Trans>Removed from this phone's access</Trans>
              ) : (
                <Trans>Its key changed: pair it again</Trans>
              )
            ) : device.reachability === "online" ? (
              <Trans>On this Wi-Fi now</Trans>
            ) : device.reachability === "offline" ? (
              <Trans>Out of reach. Changes will sync when you're on the same Wi-Fi.</Trans>
            ) : (
              <Trans>Looking for it…</Trans>
            )}
          </Txt>
          {device.pending > 0 && (
            <Txt size="supporting" weight="label">
              <Plural
                value={device.pending}
                one="# change is waiting"
                other="# changes are waiting"
              />
            </Txt>
          )}
          {device.sending > 0 && (
            <Txt size="supporting" weight="label">
              <Plural
                value={device.sending}
                one="# video is waiting to be sent"
                other="# videos are waiting to be sent"
              />
            </Txt>
          )}
          {device.skipped > 0 && (
            <Txt size="supporting">
              <Plural
                value={device.skipped}
                one="# change was skipped because what it changed is gone."
                other="# changes were skipped because what they changed is gone."
              />
            </Txt>
          )}
        </View>
      </View>
      {active ? (
        <Txt weight="label">
          <Trans>Managing this device</Trans>
        </Txt>
      ) : (
        <Button look="outline" label={<Trans>Manage this device</Trans>} onPress={onUse} />
      )}
      {device.problem && <Button label={<Trans>Pair again</Trans>} onPress={onPairAgain} />}
      {device.skipped > 0 && (
        <Button look="quiet" label={<Trans>Dismiss</Trans>} onPress={onClear} />
      )}
      <Button look="quiet" label={<Trans>Forget this device</Trans>} onPress={onForget} />
    </View>
  );
}

function Devices() {
  const { t } = useLingui();
  const router = useRouter();
  const back = useBack("/settings");
  const { lan } = useBackend();
  const status = useLanStatus();
  const [forgetting, setForgetting] = useState<LanDevice | null>(null);

  useEffect(() => {
    const stop = lan?.watch();
    lan?.syncNow();
    return stop;
  }, [lan]);
  if (!lan || !status) return null;

  return (
    <Page title={<Trans>Child devices</Trans>} onBack={back}>
      {status.devices.map((device) => (
        <Row
          key={device.id}
          device={device}
          active={device.id === status.activeId}
          onUse={() => void lan.use(device.id)}
          onForget={() => setForgetting(device)}
          onPairAgain={() => router.push("/lan-pair")}
          onClear={() => lan.clearSkipped(device.id)}
        />
      ))}
      <Button
        label={<Trans>Add another device</Trans>}
        icon={(color) => <Icon name="plus" color={color} />}
        onPress={() => router.push("/lan-pair")}
      />
      {forgetting && (
        <Dialog title={t`Forget ${forgetting.name}?`} onDismiss={() => setForgetting(null)}>
          <Txt>
            <Trans>
              This phone stops managing it, and edits and videos still waiting for it are dropped.
              The device keeps this phone in its own list until you remove it there.
            </Trans>
          </Txt>
          <Button
            label={<Trans>Forget device</Trans>}
            onPress={() => {
              const id = forgetting.id;
              setForgetting(null);
              void lan.forget(id);
            }}
          />
          <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={() => setForgetting(null)} />
        </Dialog>
      )}
    </Page>
  );
}

export default function LanDevices() {
  return (
    <Requires capability="lanRemote">
      <Devices />
    </Requires>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.s,
    padding: spacing.l,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182720",
  },
  active: { borderColor: colors.brandPlum, backgroundColor: "#A5F3D333" },
  head: { flexDirection: "row", gap: spacing.m },
  grow: { flex: 1 },
});

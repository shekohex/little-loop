/** Screen 30: which devices can watch, and taking that away. */
import { Trans, useLingui } from "@lingui/react/macro";
import type { Device } from "@littleloop/shared";
import { type DevicePlatform, deviceNameMaxLength } from "@littleloop/shared/devices";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAccount } from "../../../account/AccountProvider.tsx";
import { useMember } from "../../../account/Guard.tsx";
import { useBackend } from "../../../backend/BackendProvider.tsx";
import { Requires } from "../../../backend/Requires.tsx";
import { Button } from "../../../components/Button.tsx";
import { Dialog } from "../../../components/Dialog.tsx";
import { Field } from "../../../components/Field.tsx";
import { Icon, type IconName } from "../../../components/Icon.tsx";
import { Page } from "../../../components/Page.tsx";
import { Loading, Problem, Unreachable } from "../../../components/Status.tsx";
import { Txt } from "../../../components/Txt.tsx";
import { useLocale } from "../../../locale/LocaleProvider.tsx";
import { art } from "../../../media/artwork.ts";
import { date } from "../../../media/format.ts";
import { useBack, useLoad } from "../../../media/useLoad.ts";
import { useToast } from "../../../motion/Toast.tsx";

const icons: Record<DevicePlatform, IconName> = {
  android: "smartphone",
  iphone: "smartphone",
  ipad: "tablet",
  web: "monitor",
};

function Row({ device, onPress }: { device: Device; onPress: () => void }) {
  const { locale, isRtl } = useLocale();
  const seen = date(device.lastSeenAt, locale);
  return (
    <Pressable role="button" onPress={onPress} style={styles.row}>
      <Icon name={icons[device.platform]} size={28} />
      <View style={styles.grow}>
        <Txt weight="heading" numberOfLines={1}>
          {device.name}
        </Txt>
        <Txt size="supporting">
          {device.kind === "paired" ? (
            <Trans>Child's device</Trans>
          ) : (
            <Trans>A parent's own device</Trans>
          )}
          {" · "}
          <Trans>Last used {seen}</Trans>
        </Txt>
        {device.current && (
          <Txt size="supporting" weight="label">
            <Trans>This device</Trans>
          </Txt>
        )}
      </View>
      <Icon name={isRtl ? "chevronLeft" : "chevronRight"} size={20} />
    </Pressable>
  );
}

function Details({
  device,
  onClose,
  onChanged,
}: {
  device: Device;
  onClose: () => void;
  onChanged: (removed: Device | null) => Promise<void>;
}) {
  const backend = useBackend();
  const { t } = useLingui();
  const { member } = useMember();
  const toast = useToast();
  const householdId = member.householdId ?? "";
  const [name, setName] = useState(device.name);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const run = async (work: () => Promise<void>, removed: Device | null) => {
    setBusy(true);
    setFailed(false);
    try {
      await work();
      await onChanged(removed);
      toast(removed ? t`Access removed` : t`Name saved`);
      onClose();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  const problem = failed && (
    <Problem>
      <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
    </Problem>
  );

  if (removing) {
    const called = device.name;
    return (
      <Dialog title={t`Remove access for ${called}?`} onDismiss={onClose}>
        <Txt>
          {device.kind === "paired" ? (
            <Trans>
              It stops playing your videos as soon as it is online. Videos already downloaded there
              are removed then too.
            </Trans>
          ) : (
            <Trans>It stops playing your videos and is signed out.</Trans>
          )}
        </Txt>
        {problem}
        <Button
          label={<Trans>Remove access</Trans>}
          busy={busy}
          onPress={() => run(() => backend.devices.revoke(householdId, device.id), device)}
        />
        <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={onClose} />
      </Dialog>
    );
  }

  return (
    <Dialog title={device.name} onDismiss={onClose}>
      <Field
        label={t`Device name`}
        value={name}
        onChange={setName}
        maxLength={deviceNameMaxLength}
      />
      {problem}
      <Button
        label={<Trans>Save</Trans>}
        busy={busy}
        disabled={!name.trim() || name.trim() === device.name}
        onPress={() => run(() => backend.devices.rename(householdId, device.id, name.trim()), null)}
      />
      <Button
        look="outline"
        label={<Trans>Remove access</Trans>}
        icon={(color) => <Icon name="trash" color={color} />}
        onPress={() => setRemoving(true)}
      />
      <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={onClose} />
    </Dialog>
  );
}

function PairedDevices() {
  const backend = useBackend();
  const { t } = useLingui();
  const router = useRouter();
  const back = useBack("/settings");
  const { member } = useMember();
  const { refresh } = useAccount();
  const householdId = member.householdId ?? "";
  const { data, error, reload } = useLoad(() => backend.devices.list(householdId));
  const [opened, setOpened] = useState<Device | null>(null);
  const [picking, setPicking] = useState(false);

  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;

  return (
    <Page title={<Trans>Paired devices</Trans>} onBack={back}>
      <Image source={art("paired-devices")} style={styles.picture} contentFit="contain" alt="" />
      <View>
        <Txt size="screenHeading" weight="heading" role="heading">
          <Trans>Your paired devices</Trans>
        </Txt>
        <Txt>
          <Trans>Manage the devices your family uses with LittleLoop.</Trans>
        </Txt>
      </View>
      {data.length === 0 ? (
        <Txt style={styles.centred}>
          <Trans>No devices yet.</Trans>
        </Txt>
      ) : (
        data.map((device) => (
          <Row key={device.id} device={device} onPress={() => setOpened(device)} />
        ))
      )}
      <Button
        look="mint"
        label={<Trans>Pair a device</Trans>}
        icon={(color) => <Icon name="plus" color={color} />}
        onPress={() => router.push("/devices/pair")}
      />
      {data.length > 0 && (
        <Button
          look="outline"
          label={<Trans>Remove a device</Trans>}
          icon={(color) => <Icon name="trash" color={color} />}
          onPress={() => setPicking(true)}
        />
      )}

      {picking && (
        <Dialog title={t`Which device?`} onDismiss={() => setPicking(false)}>
          {data.map((device) => (
            <Row
              key={device.id}
              device={device}
              onPress={() => {
                setPicking(false);
                setOpened(device);
              }}
            />
          ))}
          <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={() => setPicking(false)} />
        </Dialog>
      )}
      {opened && (
        <Details
          key={opened.id}
          device={opened}
          onClose={() => setOpened(null)}
          // Removing this very device also ends this sign-in.
          onChanged={async (removed) => {
            if (removed?.current) await refresh();
            else await reload();
          }}
        />
      )}
    </Page>
  );
}

export default function PairedDevicesScreen() {
  return (
    <Requires capability="linkPairing">
      <PairedDevices />
    </Requires>
  );
}

const styles = StyleSheet.create({
  picture: { alignSelf: "center", width: 220, height: 140 },
  centred: { textAlign: "center" },
  row: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182720",
    backgroundColor: colors.surfaceCream,
  },
  grow: { flex: 1 },
});

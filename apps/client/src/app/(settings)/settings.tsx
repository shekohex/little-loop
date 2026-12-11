/**
 * Screen 13, behind the PIN. On a parent's device it is a tab; on a child's
 * device it is all a grown-up gets: nothing about the library.
 */
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { localeNames } from "@littleloop/i18n";
import { spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState, useSyncExternalStore } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useAccount } from "../../account/AccountProvider.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { canSwitchMode } from "../../backend/mode";
import { useChildren } from "../../children/ChildrenProvider.tsx";
import { Button } from "../../components/Button.tsx";
import { ChildName } from "../../components/ChildName.tsx";
import { Dialog } from "../../components/Dialog.tsx";
import { EnterChildModeButton } from "../../components/EnterChildModeButton.tsx";
import { KeepInAppCard } from "../../components/KeepInAppCard.tsx";
import { ParentTabs } from "../../components/ParentTabs.tsx";
import { Screen } from "../../components/Screen.tsx";
import { SettingRow, SettingsCard } from "../../components/Settings.tsx";
import { Problem } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { UpdateNotice } from "../../components/UpdateNotice.tsx";
import { FreeNotice } from "../../entitlement/FreeNotice.tsx";
import { UnlockCard } from "../../entitlement/UnlockCard.tsx";
import { captureThisScreen } from "../../feedback/attachments";
import { holdLastScreen } from "../../feedback/lastScreen.ts";
import { useLanStatus } from "../../lan/useLanStatus.ts";
import { useLocale } from "../../locale/LocaleProvider.tsx";
import { art } from "../../media/artwork.ts";
import { bytes } from "../../media/format.ts";
import { useMotion } from "../../motion/MotionProvider.tsx";
import { PrivacyCard } from "../../privacy/PrivacyCard.tsx";
import type { VideoEnd } from "../../viewing/videoEnd.ts";

function ViewingTimeCard() {
  const router = useRouter();
  const { settings } = useBackend();
  const { account } = useAccount();
  const { managed, scopeOf, loaded } = useChildren();
  const householdId = account.status === "member" ? (account.member.householdId ?? "") : "";
  const scope = scopeOf(managed);
  const [limit, setLimit] = useState<number | null | undefined>(undefined);
  useFocusEffect(
    useCallback(() => {
      if (!loaded) return;
      void settings
        .viewing(householdId, scope)
        .then((allowance) => setLimit(allowance.limitMinutes))
        .catch(() => setLimit(undefined));
    }, [settings, householdId, scope, loaded]),
  );
  return (
    <SettingsCard
      icon="clock"
      title={<Trans>Viewing time</Trans>}
      detail={<Trans>How long one session on this device lasts.</Trans>}
    >
      <SettingRow
        label={<Trans>Session limit</Trans>}
        value={
          limit === undefined ? (
            ""
          ) : limit === null ? (
            <Trans>No limit</Trans>
          ) : (
            <Plural value={limit} one="# minute" other="# minutes" />
          )
        }
        onPress={() => router.push("/viewing-time")}
      />
    </SettingsCard>
  );
}

function PlaybackCard() {
  const router = useRouter();
  const { settings } = useBackend();
  const { account } = useAccount();
  const { managed, scopeOf, loaded } = useChildren();
  const householdId = account.status === "member" ? (account.member.householdId ?? "") : "";
  const scope = scopeOf(managed);
  const [videoEnd, setVideoEnd] = useState<VideoEnd | undefined>(undefined);
  useFocusEffect(
    useCallback(() => {
      if (!loaded) return;
      void settings
        .videoEnd(householdId, scope)
        .then(setVideoEnd)
        .catch(() => setVideoEnd(undefined));
    }, [settings, householdId, scope, loaded]),
  );
  return (
    <SettingsCard
      icon="film"
      title={<Trans>Playback</Trans>}
      detail={<Trans>What happens on this device when a video ends.</Trans>}
    >
      <SettingRow
        label={<Trans>When a video ends</Trans>}
        value={
          videoEnd === undefined ? (
            ""
          ) : videoEnd === "next" ? (
            <Trans>Next video</Trans>
          ) : (
            <Trans>Again</Trans>
          )
        }
        onPress={() => router.push("/video-end")}
      />
    </SettingsCard>
  );
}

/** The children of this household, when it can hold several. */
function ChildrenCard() {
  const router = useRouter();
  const { children, several } = useChildren();
  return (
    <SettingsCard
      icon="userRound"
      title={<Trans>Children</Trans>}
      detail={<Trans>Add, edit or remove a child. Each has their own albums and time limit.</Trans>}
    >
      <SettingRow
        label={<Trans>Manage children</Trans>}
        value={
          several ? (
            <Plural value={children.length} one="# child" other="# children" />
          ) : children[0] ? (
            <ChildName child={children[0]} />
          ) : undefined
        }
        onPress={() => router.push("/children")}
      />
    </SettingsCard>
  );
}

/** The child devices this phone manages: which one is active, and a way to the list. */
function LanDevicesCard() {
  const router = useRouter();
  const { lan } = useBackend();
  const status = useLanStatus();
  const active = status?.devices.find((device) => device.id === status.activeId);
  if (!lan) return null;
  return (
    <SettingsCard
      icon="tablet"
      title={<Trans>Child devices</Trans>}
      detail={<Trans>The devices you manage over your home Wi-Fi.</Trans>}
    >
      <SettingRow
        label={<Trans>Paired devices</Trans>}
        value={active?.name}
        onPress={() => router.push("/lan-devices")}
      />
    </SettingsCard>
  );
}

function DownloadsCard() {
  const router = useRouter();
  const { downloads } = useBackend();
  const { files } = useSyncExternalStore(downloads.subscribe, downloads.state);
  const used = [...files.values()].reduce((sum, size) => sum + size, 0);
  return (
    <SettingsCard
      icon="download"
      title={<Trans>Downloads and cache</Trans>}
      detail={<Trans>Videos kept on this device, to watch without a connection.</Trans>}
    >
      <SettingRow
        label={<Trans>Offline downloads</Trans>}
        value={downloads.supported ? bytes(used) : <Trans>Android only</Trans>}
        onPress={() => router.push("/downloads")}
      />
    </SettingsCard>
  );
}

/** What can take this device's access away, asked about before it happens. */
function Leave({
  title,
  detail,
  confirm,
  onConfirm,
  onCancel,
}: {
  title: string;
  detail: string;
  confirm: string;
  onConfirm: () => Promise<boolean>;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <Dialog title={title} onDismiss={onCancel}>
      <Txt>{detail}</Txt>
      {failed && (
        <Problem>
          <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
        </Problem>
      )}
      <Button
        label={confirm}
        busy={busy}
        onPress={async () => {
          setBusy(true);
          setFailed(false);
          if (await onConfirm()) return;
          setBusy(false);
          setFailed(true);
        }}
      />
      <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={onCancel} />
    </Dialog>
  );
}

export default function Settings() {
  const { t } = useLingui();
  const router = useRouter();
  const { locale } = useLocale();
  const { account, signOut, unpair } = useAccount();
  const { capabilities, server, mode } = useBackend();
  const [leaving, setLeaving] = useState(false);
  const { calm } = useMotion().settings;
  const member = account.status === "member" ? account.member : null;
  const device = account.status === "paired" ? account.device : null;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.head}>
          <Txt size="screenHeading" weight="heading" role="heading" style={styles.grow}>
            <Trans>Settings</Trans>
          </Txt>
          <Image source={art("settings")} style={styles.picture} contentFit="contain" alt="" />
        </View>

        <UpdateNotice />
        <FreeNotice />
        {member && capabilities.multiChild && <ChildrenCard />}
        <ViewingTimeCard />
        <PlaybackCard />
        {capabilities.childMode && <KeepInAppCard />}
        {capabilities.offlineCopies && <DownloadsCard />}

        <SettingsCard
          icon="globe"
          title={<Trans>Language</Trans>}
          detail={<Trans>The language of the app, not of the videos.</Trans>}
        >
          <SettingRow
            label={<Trans>App language</Trans>}
            value={localeNames[locale]}
            onPress={() => router.push("/language")}
          />
        </SettingsCard>

        {member && (
          <SettingsCard
            icon="sparkles"
            title={<Trans>Motion & celebrations</Trans>}
            detail={<Trans>How lively the app is, for you and your child.</Trans>}
          >
            <SettingRow
              label={<Trans>Calm mode and animations</Trans>}
              value={calm ? <Trans>Calm</Trans> : undefined}
              onPress={() => router.push("/motion")}
            />
          </SettingsCard>
        )}

        {member && canSwitchMode && (
          <SettingsCard
            icon="database"
            title={<Trans>Where your videos live</Trans>}
            detail={<Trans>On this device, on your own server, or on a child's device.</Trans>}
          >
            <SettingRow
              label={<Trans>Change where they live</Trans>}
              value={
                mode === "local" ? (
                  <Trans>This device</Trans>
                ) : mode === "lan" ? (
                  <Trans>Child's device</Trans>
                ) : (
                  <Trans>My server</Trans>
                )
              }
              onPress={() => router.push("/mode")}
            />
            {mode === "self-hosted" && (
              <SettingRow
                label={<Trans>Copy my library</Trans>}
                onPress={() => router.push("/copy-library")}
              />
            )}
          </SettingsCard>
        )}

        {member && capabilities.linkPairing && (
          <SettingsCard
            icon="tablet"
            title={<Trans>Child devices</Trans>}
            detail={<Trans>Pair a device for your child, or take its access away.</Trans>}
          >
            <SettingRow
              label={<Trans>Paired devices</Trans>}
              onPress={() => router.push("/devices")}
            />
          </SettingsCard>
        )}

        {member && capabilities.lanHost && (
          <SettingsCard
            icon="smartphone"
            title={<Trans>Parent's phone</Trans>}
            detail={<Trans>Let a parent's phone on your home Wi-Fi manage this device.</Trans>}
          >
            <SettingRow
              label={<Trans>Manage from a phone</Trans>}
              onPress={() => router.push("/lan-host")}
            />
          </SettingsCard>
        )}

        {member && capabilities.lanRemote && <LanDevicesCard />}

        {(member || device) && <UnlockCard />}

        {member && (
          <SettingsCard
            icon="mail"
            title={<Trans>Feedback</Trans>}
            detail={
              <Trans>
                Write to the LittleLoop team, with a screenshot if you like. The email holds only
                the app version, the mode, the Android version and the language. Nothing about your
                child.
              </Trans>
            }
          >
            <SettingRow
              label={<Trans>Send feedback</Trans>}
              onPress={async () => {
                // This is a parent-side screen behind the PIN; it is kept in the
                // cache only if the grown-up attaches it, and dropped otherwise.
                holdLastScreen(await captureThisScreen());
                router.push("/feedback");
              }}
            />
          </SettingsCard>
        )}

        {member && <PrivacyCard />}

        {capabilities.customServer && (
          <SettingsCard
            icon="database"
            title={<Trans>Advanced</Trans>}
            detail={<Trans>Use a different LittleLoop server.</Trans>}
          >
            <SettingRow
              label={<Trans>Server</Trans>}
              value={
                server.origin === server.defaultOrigin ? (
                  <Trans>Default</Trans>
                ) : (
                  server.origin.replace(/^https?:\/\//, "")
                )
              }
              onPress={() => router.push("/server")}
            />
          </SettingsCard>
        )}

        {member && (
          <SettingsCard
            icon={capabilities.accounts ? "userRound" : "lockKeyhole"}
            title={capabilities.accounts ? <Trans>Account</Trans> : <Trans>Parent PIN</Trans>}
            detail={
              capabilities.accounts ? (
                member.email
              ) : (
                <Trans>Your videos and settings stay on this device.</Trans>
              )
            }
          >
            <SettingRow
              label={<Trans>Change PIN</Trans>}
              onPress={() => router.push("/reset-pin")}
            />
            {member.isServerAdmin && capabilities.admin && (
              <SettingRow
                label={<Trans>Server admin</Trans>}
                onPress={() => router.push("/admin")}
              />
            )}
            {capabilities.accounts && (
              <SettingRow label={<Trans>Sign out</Trans>} danger onPress={() => setLeaving(true)} />
            )}
          </SettingsCard>
        )}

        {device && (
          <SettingsCard icon="tablet" title={<Trans>This device</Trans>} detail={device.name}>
            <SettingRow
              label={<Trans>Change PIN</Trans>}
              onPress={() => router.push("/reset-pin")}
            />
            <SettingRow
              label={<Trans>Stop using as a child's device</Trans>}
              danger
              onPress={() => setLeaving(true)}
            />
          </SettingsCard>
        )}

        {capabilities.childMode && <EnterChildModeButton />}
      </ScrollView>
      {member && <ParentTabs current="settings" />}

      {leaving &&
        (member ? (
          <Leave
            title={t`Sign out of this device?`}
            detail={t`Its PIN and any downloads are removed. Your library stays.`}
            confirm={t`Sign out`}
            onConfirm={signOut}
            onCancel={() => setLeaving(false)}
          />
        ) : (
          <Leave
            title={t`Stop using this device for your child?`}
            detail={t`It will no longer play your videos, and its downloads are removed.`}
            confirm={t`Remove access`}
            onConfirm={unpair}
            onCancel={() => setLeaving(false)}
          />
        ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.l, gap: spacing.m },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  grow: { flex: 1 },
  picture: { width: 88, height: 72 },
});

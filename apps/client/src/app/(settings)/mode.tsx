/**
 * Where the videos live: this device, the family's own server, or a child's
 * device managed over Wi-Fi. Behind the PIN, like every other setting. Switching
 * never deletes anything: each place keeps what it holds, and switching back
 * finds it again. The screen says so before it does anything.
 */
import { Trans } from "@lingui/react/macro";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { canSwitchMode, switchBackendMode } from "../../backend/mode";
import type { BackendMode } from "../../backend/types.ts";
import { Button } from "../../components/Button.tsx";
import { Dialog } from "../../components/Dialog.tsx";
import { ModeCard } from "../../components/ModeCard.tsx";
import { Page } from "../../components/Page.tsx";
import { SettingRow, SettingsCard } from "../../components/Settings.tsx";
import { Txt } from "../../components/Txt.tsx";
import { useBack } from "../../media/useLoad.ts";

const choices = ["local", "lan", "self-hosted"] as const satisfies ReadonlyArray<BackendMode>;
type Choice = (typeof choices)[number];

/** What the grown-up is told before a switch, which is what happens to the data on each side. */
function WhatHappens({ from, to }: { from: BackendMode; to: Choice }) {
  return (
    <>
      <Txt>
        {to === "local" ? (
          <Trans>
            This device will show the videos kept on it. Whatever your server or your child's device
            holds stays exactly where it is.
          </Trans>
        ) : to === "self-hosted" ? (
          <Trans>
            You will sign in to your server and set up a PIN there. The videos kept on this device
            stay on it, untouched, and come back when you switch back.
          </Trans>
        ) : (
          <Trans>
            This phone will manage a child's device over your home Wi-Fi. The videos kept on this
            phone stay on it, untouched.
          </Trans>
        )}
      </Txt>
      <Txt>
        <Trans>Nothing is deleted. You can switch back at any time.</Trans>
      </Txt>
      {from === "local" && to === "self-hosted" && (
        <Txt size="supporting">
          <Trans>
            Once you are signed in, Settings has "Copy my library" to put this device's videos on
            your server, if you want them there too.
          </Trans>
        </Txt>
      )}
    </>
  );
}

export default function WhereVideosLive() {
  const back = useBack("/settings");
  const router = useRouter();
  const { mode, capabilities } = useBackend();
  const [asking, setAsking] = useState<Choice | null>(null);
  const [busy, setBusy] = useState(false);

  const current: BackendMode = mode;
  const others = choices.filter((choice) => choice !== current);

  const go = async (to: Choice) => {
    setBusy(true);
    await switchBackendMode(to);
  };

  return (
    <Page title={<Trans>Where your videos live</Trans>} onBack={back}>
      <Txt style={styles.centred}>
        <Trans>
          Each place keeps its own videos. Switching only changes which one this app shows, and
          nothing is deleted.
        </Trans>
      </Txt>

      <ModeCard
        picture={
          current === "local"
            ? "empty-child-mode"
            : current === "lan"
              ? "paired-devices"
              : "settings"
        }
        tag={<Trans>In use now</Trans>}
        selected
        title={
          current === "local" ? (
            <Trans>On this device</Trans>
          ) : current === "lan" ? (
            <Trans>Managing my child's device</Trans>
          ) : (
            <Trans>My own server</Trans>
          )
        }
        detail={
          current === "local" ? (
            <Trans>The videos are kept on this device. No account is needed.</Trans>
          ) : current === "lan" ? (
            <Trans>This phone adds videos and sets limits on a child's device over Wi-Fi.</Trans>
          ) : (
            <Trans>The videos are kept on your server, and this device signs in to it.</Trans>
          )
        }
      />

      <Txt size="childLabel" weight="heading" role="heading">
        <Trans>Switch to</Trans>
      </Txt>
      {others.map((choice) => (
        <ModeCard
          key={choice}
          picture={
            choice === "local"
              ? "empty-child-mode"
              : choice === "lan"
                ? "paired-devices"
                : "settings"
          }
          title={
            choice === "local" ? (
              <Trans>Keep everything on this device</Trans>
            ) : choice === "lan" ? (
              <Trans>Manage my child's device</Trans>
            ) : (
              <Trans>Connect to my own server</Trans>
            )
          }
          detail={
            choice === "local" ? (
              <Trans>No account and no internet needed.</Trans>
            ) : choice === "lan" ? (
              <Trans>Pair this phone with your child's device over Wi-Fi.</Trans>
            ) : (
              <Trans>Sign in to a LittleLoop server that you or your family run.</Trans>
            )
          }
          busy={busy}
          onPress={() => setAsking(choice)}
        />
      ))}
      <ModeCard
        picture="offline"
        tag={<Trans>Coming soon</Trans>}
        title={<Trans>Cloud</Trans>}
        detail={<Trans>We would keep it for you. Not available yet.</Trans>}
        disabled
      />

      {capabilities.lanRemote && (
        <SettingsCard
          icon="tablet"
          title={<Trans>Child devices</Trans>}
          detail={<Trans>Pair another device, or stop managing one.</Trans>}
        >
          <SettingRow
            label={<Trans>Paired devices</Trans>}
            onPress={() => router.push("/lan-devices")}
          />
        </SettingsCard>
      )}

      {asking && canSwitchMode && (
        <Dialog
          title={
            asking === "local" ? (
              <Trans>Keep everything on this device?</Trans>
            ) : asking === "lan" ? (
              <Trans>Manage a child's device?</Trans>
            ) : (
              <Trans>Connect to your own server?</Trans>
            )
          }
          onDismiss={() => !busy && setAsking(null)}
        >
          <WhatHappens from={current} to={asking} />
          <Button label={<Trans>Switch</Trans>} busy={busy} onPress={() => void go(asking)} />
          <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={() => setAsking(null)} />
        </Dialog>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
});

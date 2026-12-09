/**
 * Android, a device being set up for a child: how will a grown-up manage it?
 * From their phone over the home Wi-Fi (the device keeps its own library, as in
 * Local mode), or from the family's own server. Either one carries on to the
 * screen that pairs the two.
 */
import { Trans } from "@lingui/react/macro";
import { Image } from "expo-image";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
import { useAccount } from "../account/AccountProvider.tsx";
import { useBackend } from "../backend/BackendProvider.tsx";
import {
  canKeepOnDevice,
  chooseBackendMode,
  keepOnDevice,
  switchBackendMode,
} from "../backend/mode";
import { setupPath } from "../child/setupPath.ts";
import { GrownUpGate } from "../components/GrownUpGate.tsx";
import { GrownUpsBadge } from "../components/GrownUpsBadge.tsx";
import { ModeCard } from "../components/ModeCard.tsx";
import { Page } from "../components/Page.tsx";
import { Loading } from "../components/Status.tsx";
import { Txt } from "../components/Txt.tsx";
import { isStore } from "../config/flavor.ts";
import { art } from "../media/artwork.ts";

function Choices({ onBack }: { onBack: () => void }) {
  const { server } = useBackend();
  const router = useRouter();
  const { refresh } = useAccount();
  const short = useWindowDimensions().height < 760;
  const [busy, setBusy] = useState(false);

  const overWifi = async () => {
    setBusy(true);
    await setupPath.set("wifi");
    await keepOnDevice();
  };

  const fromServer = async () => {
    setBusy(true);
    await setupPath.set("server");
    await chooseBackendMode("self-hosted");
    // No server address yet: the app starts again on the screen that asks for it.
    if (isStore && !server.origin) return void (await switchBackendMode("self-hosted"));
    await refresh();
    router.replace("/pair");
  };

  return (
    <Page onBack={onBack}>
      <GrownUpsBadge />
      {!short && (
        <Image source={art("paired-devices")} style={styles.picture} contentFit="contain" alt="" />
      )}
      <Txt size="screenHeading" weight="heading" role="heading" style={styles.centred}>
        <Trans>How will you manage this device?</Trans>
      </Txt>
      <Txt style={styles.centred}>
        <Trans>This is where your child will watch. Choose where you'll add videos from.</Trans>
      </Txt>
      <ModeCard
        picture="empty-child-mode"
        tag={<Trans>Recommended</Trans>}
        title={<Trans>From a parent's phone on our home Wi-Fi</Trans>}
        detail={
          <Trans>
            No account needed. Set a PIN here, then scan this device's code with the parent's phone.
          </Trans>
        }
        busy={busy}
        onPress={() => void overWifi()}
      />
      <ModeCard
        picture="settings"
        title={<Trans>From our family server</Trans>}
        detail={
          <Trans>
            For a LittleLoop server that you or your family run. You'll need its address and a
            pairing code.
          </Trans>
        }
        busy={busy}
        onPress={() => void fromServer()}
      />
    </Page>
  );
}

export default function ChildDevice() {
  const { account } = useAccount();
  const { mode } = useBackend();
  const router = useRouter();
  const back = () => router.replace("/");
  if (account.status === "loading") return <Loading />;
  // A link must not offer this to a device that already belongs to someone.
  const taken = account.status === "member" || account.status === "paired" || mode === "lan";
  if (!canKeepOnDevice || taken) return <Redirect href="/" />;
  return (
    <GrownUpGate onBack={back}>
      <Choices onBack={back} />
    </GrownUpGate>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
  picture: { alignSelf: "center", width: 180, height: 120 },
});

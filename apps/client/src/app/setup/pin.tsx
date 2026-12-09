import { Trans } from "@lingui/react/macro";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { useAccount } from "../../account/AccountProvider.tsx";
import { Guard, mayChoosePin, useMember } from "../../account/Guard.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import type { SignInRefusal } from "../../backend/types.ts";
import { Button } from "../../components/Button.tsx";
import { ChoosePin } from "../../components/ChoosePin.tsx";
import { GoogleMark } from "../../components/GoogleMark.tsx";
import { passedGrownUpGate, resetGrownUpGate } from "../../components/GrownUpGate.tsx";
import { GrownUpsBadge } from "../../components/GrownUpsBadge.tsx";
import { NeedsNewCode } from "../../components/NeedsNewCode.tsx";
import { Page } from "../../components/Page.tsx";
import { SignInRefused } from "../../components/SignInRefused.tsx";
import { Txt } from "../../components/Txt.tsx";
import { deviceOwner, pairingGraceSeconds } from "../../pin/owner.ts";
import { freshSignInSeconds } from "../../pin/reset.ts";

/** From here on the PIN is what is asked, so the grown-up pass is dropped. */
const usePinChosen = () => {
  const { unlock } = useAccount();
  return async () => {
    resetGrownUpGate();
    await unlock();
  };
};

/**
 * A session that has been sitting on a device is not proof that a grown-up is
 * holding it, so choosing a PIN then needs Google again.
 */
function ConfirmItIsYou() {
  const { refresh, signOut } = useAccount();
  const { session } = useBackend();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<SignInRefusal | null>(null);

  const confirm = async () => {
    setBusy(true);
    setRefused(null);
    const result = await session.signInWithGoogle("/");
    if (result === "started" || result === "unreachable") await refresh();
    else setRefused(result);
    setBusy(false);
  };

  return (
    <Page
      step={3}
      footer={
        <>
          <Button
            label={<Trans>Continue with Google</Trans>}
            icon={() => <GoogleMark />}
            busy={busy}
            onPress={confirm}
          />
          <Button look="quiet" label={<Trans>Sign out</Trans>} onPress={signOut} />
        </>
      }
    >
      <Txt size="screenHeading" weight="heading" role="heading" style={styles.centred}>
        <Trans>Confirm it's you</Trans>
      </Txt>
      <GrownUpsBadge />
      <Txt style={styles.centred}>
        <Trans>Sign in with Google again before setting a PIN on this device.</Trans>
      </Txt>
      {refused && <SignInRefused reason={refused} />}
    </Page>
  );
}

function AdultPin() {
  const backend = useBackend();
  const { member } = useMember();
  const [stale, setStale] = useState(member.signInAgeSeconds > freshSignInSeconds);
  const chosen = usePinChosen();
  if (stale) return <ConfirmItIsYou />;
  return (
    <ChoosePin
      owner={member.userId}
      questionAnswered={passedGrownUpGate()}
      step={3}
      stillAllowed={async () => {
        const current = await backend.session.me();
        return current !== null && current.signInAgeSeconds <= freshSignInSeconds;
      }}
      onRefused={() => setStale(true)}
      onChosen={chosen}
    />
  );
}

/** The PIN of a child device, chosen on it right after pairing. */
function DevicePin({ allowed }: { allowed: boolean }) {
  const backend = useBackend();
  const chosen = usePinChosen();
  const [refused, setRefused] = useState(!allowed);
  if (refused) return <NeedsNewCode />;
  return (
    <ChoosePin
      owner={deviceOwner}
      questionAnswered={passedGrownUpGate()}
      stillAllowed={async () => {
        const device = await backend.devices.session();
        return device !== null && device.pairedSecondsAgo < pairingGraceSeconds;
      }}
      onRefused={() => setRefused(true)}
      onChosen={chosen}
    />
  );
}

function PinForThisDevice() {
  const { account } = useAccount();
  return account.status === "paired" ? <DevicePin allowed={mayChoosePin(account)} /> : <AdultPin />;
}

export default function PinStep() {
  return (
    <Guard area="pin">
      <PinForThisDevice />
    </Guard>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
});

import { Trans, useLingui } from "@lingui/react/macro";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { useAccount } from "../account/AccountProvider.tsx";
import { Guard, useMember } from "../account/Guard.tsx";
import { useBackend } from "../backend/BackendProvider.tsx";
import type { SignInRefusal } from "../backend/types.ts";
import { Button } from "../components/Button.tsx";
import { ChoosePin } from "../components/ChoosePin.tsx";
import { GoogleMark } from "../components/GoogleMark.tsx";
import { GrownUpsBadge } from "../components/GrownUpsBadge.tsx";
import { Icon } from "../components/Icon.tsx";
import { NeedsNewCode } from "../components/NeedsNewCode.tsx";
import { Page } from "../components/Page.tsx";
import { SignInRefused } from "../components/SignInRefused.tsx";
import { Loading, Problem } from "../components/Status.tsx";
import { Txt } from "../components/Txt.tsx";
import { deviceLockSet, proveDeviceOwner } from "../pin/deviceCredential";
import { deviceOwner, pairingGraceSeconds } from "../pin/owner.ts";
import {
  cancelPinReset,
  freshSignInSeconds,
  pinResetReady,
  requestPinReset,
} from "../pin/reset.ts";

/** `null` while looking. */
const useResetReady = (owner: string, signedInAt: number) => {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    void pinResetReady(owner, signedInAt).then(setReady);
  }, [owner, signedInAt]);
  return [ready, setReady] as const;
};

/**
 * With no account, the proof is the phone's own screen lock. A phone with no
 * lock can only ask the grown-up question, and says so.
 */
function DeviceLockGate({
  onPassed,
  onCancel,
}: {
  /** `proved` is true only when the phone's own screen lock was used. */
  onPassed: (proved: boolean) => void;
  onCancel: () => void;
}) {
  const { t } = useLingui();
  const [lock, setLock] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    void deviceLockSet().then(setLock);
  }, []);

  const prove = async () => {
    setBusy(true);
    setRefused(false);
    if (await proveDeviceOwner(t`Set a new LittleLoop PIN`)) {
      onPassed(true);
      return;
    }
    setBusy(false);
    setRefused(true);
  };

  if (lock === null) return <Loading />;
  return (
    <Page
      title={<Trans>Reset parent PIN</Trans>}
      onBack={onCancel}
      footer={
        <>
          <Button
            label={lock ? <Trans>Use the phone's screen lock</Trans> : <Trans>Continue</Trans>}
            icon={(color) => <Icon name="lockKeyhole" color={color} />}
            busy={busy}
            onPress={lock ? prove : () => onPassed(false)}
          />
          <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={onCancel} />
        </>
      }
    >
      <GrownUpsBadge />
      {lock ? (
        <Txt style={styles.centred}>
          <Trans>To set a new PIN, unlock this phone with its screen lock first.</Trans>
        </Txt>
      ) : (
        <Txt style={styles.centred}>
          <Trans>
            This phone has no screen lock, so only a question for grown-ups protects the PIN. Set a
            screen lock in the phone's settings to protect it better.
          </Trans>
        </Txt>
      )}
      {refused && (
        <Problem>
          <Trans>The phone didn't unlock. Please try again.</Trans>
        </Problem>
      )}
    </Page>
  );
}

/** Changing or forgetting the PIN both go through Google first. */
function ResetAdultPin() {
  const backend = useBackend();
  const router = useRouter();
  const { member } = useMember();
  const { unlocked, unlock, refresh } = useAccount();
  // With no accounts the proof is the phone's own screen lock (`DeviceLockGate`).
  const proofNeeded = backend.capabilities.accounts;
  // Better Auth returns here with `?error=` when sign-in is refused.
  const { error } = useLocalSearchParams<{ error?: string }>();
  const [busy, setBusy] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const [refused, setRefused] = useState<SignInRefusal | null>(null);
  const [ready, setReady] = useResetReady(member.userId, member.signedInAt);
  const [deviceProved, setDeviceProved] = useState(false);
  // The grown-up question stays only for a phone with no screen lock.
  const [lockUsed, setLockUsed] = useState(false);

  const reauthenticate = async () => {
    setBusy(true);
    setUnreachable(false);
    setRefused(null);
    await requestPinReset(member);
    const result = await backend.session.signInWithGoogle("/reset-pin");
    if (result === "started") {
      // The web page has left by now; Android carries on here.
      await refresh();
    } else {
      await cancelPinReset();
      if (result === "unreachable") setUnreachable(true);
      else setRefused(result);
    }
    setBusy(false);
  };

  const cancel = async () => {
    await cancelPinReset();
    router.replace(unlocked ? "/settings" : "/unlock");
  };

  if (proofNeeded && ready === null) return <Loading />;
  if (!proofNeeded && !deviceProved) {
    return (
      <DeviceLockGate
        onPassed={(proved) => {
          setLockUsed(proved);
          setDeviceProved(true);
        }}
        onCancel={cancel}
      />
    );
  }
  if (!proofNeeded || ready) {
    return (
      <ChoosePin
        owner={member.userId}
        questionAnswered={!proofNeeded && lockUsed}
        onBack={cancel}
        stillAllowed={async () => {
          const current = await backend.session.me();
          return current !== null && current.signInAgeSeconds <= freshSignInSeconds;
        }}
        onRefused={() => setReady(false)}
        onChosen={async () => {
          await cancelPinReset();
          await unlock();
          router.replace("/settings");
        }}
      />
    );
  }

  return (
    <Page
      title={<Trans>Reset parent PIN</Trans>}
      onBack={cancel}
      footer={
        <>
          <Button
            label={<Trans>Continue with Google</Trans>}
            icon={() => <GoogleMark />}
            busy={busy}
            onPress={reauthenticate}
          />
          <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={cancel} />
        </>
      }
    >
      <GrownUpsBadge />
      <Txt style={styles.centred}>
        <Trans>To set a new PIN, sign in with Google again as the owner of this account.</Trans>
      </Txt>
      <Txt weight="label" style={styles.centred}>
        {member.email}
      </Txt>
      {refused ? (
        <SignInRefused reason={refused} />
      ) : unreachable ? (
        <Problem>
          <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
        </Problem>
      ) : (
        error && (
          <Problem>
            <Trans>Sign-in didn't finish. Please try again.</Trans>
          </Problem>
        )
      )}
    </Page>
  );
}

/** On a child device the proof is a new pairing code, entered just now. */
function ResetDevicePin() {
  const backend = useBackend();
  const router = useRouter();
  const { unlock } = useAccount();
  const [ready, setReady] = useResetReady(deviceOwner, 1);
  if (ready === null) return <Loading />;
  if (!ready) return <NeedsNewCode />;
  return (
    <ChoosePin
      owner={deviceOwner}
      onBack={() => router.replace("/albums")}
      stillAllowed={async () => {
        const device = await backend.devices.session();
        return device !== null && device.pairedSecondsAgo < pairingGraceSeconds;
      }}
      onRefused={() => setReady(false)}
      onChosen={async () => {
        await cancelPinReset();
        await unlock();
        router.replace("/settings");
      }}
    />
  );
}

function ResetPin() {
  const { account } = useAccount();
  return account.status === "paired" ? <ResetDevicePin /> : <ResetAdultPin />;
}

export default function ResetPinScreen() {
  return (
    <Guard area="onboarded">
      <ResetPin />
    </Guard>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
});

import { Trans } from "@lingui/react/macro";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { useAccount } from "../../account/AccountProvider.tsx";
import { Guard, useMember } from "../../account/Guard.tsx";
import { api } from "../../api";
import { signInWithGoogle } from "../../auth/google.ts";
import { Button } from "../../components/Button.tsx";
import { GoogleMark } from "../../components/GoogleMark.tsx";
import { GrownUpsBadge } from "../../components/GrownUpsBadge.tsx";
import { Page } from "../../components/Page.tsx";
import { PinPad } from "../../components/PinPad.tsx";
import { Problem } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { pinLength, setPin } from "../../pin/pin.ts";
import { freshSignInSeconds } from "../../pin/reset.ts";

/**
 * A session that has been sitting on a device is not proof that a grown-up is
 * holding it, so choosing a PIN then needs Google again.
 */
function ConfirmItIsYou() {
  const { refresh, signOut } = useAccount();
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    await signInWithGoogle("/");
    await refresh();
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
    </Page>
  );
}

/** Screen 03: choose six digits, then type them once more. */
function ChoosePin() {
  const { member } = useMember();
  const { unlock } = useAccount();
  const [first, setFirst] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"mismatch" | "save" | null>(null);
  const [stale, setStale] = useState(member.signInAgeSeconds > freshSignInSeconds);

  if (stale) return <ConfirmItIsYou />;

  const submit = async () => {
    if (first === null) {
      setFirst(value);
      setValue("");
      setProblem(null);
      return;
    }
    if (value !== first) {
      setFirst(null);
      setValue("");
      setProblem("mismatch");
      return;
    }
    setBusy(true);
    try {
      const current = await api.me();
      if (!current || current.signInAgeSeconds > freshSignInSeconds) return setStale(true);
      await setPin(member.userId, value);
      await unlock();
    } catch {
      setProblem("save");
      setBusy(false);
    }
  };

  return (
    <Page
      step={3}
      onBack={
        first === null
          ? undefined
          : () => {
              setFirst(null);
              setValue("");
            }
      }
      footer={
        <Button
          label={<Trans>Continue</Trans>}
          busy={busy}
          disabled={value.length < pinLength}
          onPress={submit}
        />
      }
    >
      <Txt size="screenHeading" weight="heading" role="heading" style={styles.centred}>
        {first === null ? <Trans>Set a parent PIN</Trans> : <Trans>Enter the PIN again</Trans>}
      </Txt>
      <GrownUpsBadge />
      <Txt style={styles.centred}>
        <Trans>Use a PIN to keep your child in their safe space.</Trans>
      </Txt>
      {problem && (
        <Problem>
          {problem === "mismatch" ? (
            <Trans>The PINs don't match. Start again.</Trans>
          ) : (
            <Trans>Couldn't save the PIN on this device. Try again.</Trans>
          )}
        </Problem>
      )}
      <PinPad value={value} onChange={setValue} disabled={busy} />
    </Page>
  );
}

export default function PinStep() {
  return (
    <Guard area="pin">
      <ChoosePin />
    </Guard>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
});

import { Trans } from "@lingui/react/macro";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { useAccount } from "../account/AccountProvider.tsx";
import { Guard, useMember } from "../account/Guard.tsx";
import { signInWithGoogle } from "../auth/google.ts";
import { Button } from "../components/Button.tsx";
import { GoogleMark } from "../components/GoogleMark.tsx";
import { GrownUpsBadge } from "../components/GrownUpsBadge.tsx";
import { Page } from "../components/Page.tsx";
import { Problem } from "../components/Status.tsx";
import { Txt } from "../components/Txt.tsx";
import { cancelPinReset, requestPinReset } from "../pin/reset.ts";

/** Changing or forgetting the PIN both go through Google first. */
function ResetPin() {
  const router = useRouter();
  const { member } = useMember();
  const { unlocked, refresh } = useAccount();
  // Better Auth returns here with `?error=` when sign-in is refused.
  const { error } = useLocalSearchParams<{ error?: string }>();
  const [busy, setBusy] = useState(false);
  const [unreachable, setUnreachable] = useState(false);

  const reauthenticate = async () => {
    setBusy(true);
    setUnreachable(false);
    await requestPinReset(member);
    const result = await signInWithGoogle("/reset-pin");
    if (result === "unreachable") {
      await cancelPinReset();
      setUnreachable(true);
    } else {
      // Android comes back here; the web page has already left.
      await refresh();
    }
    setBusy(false);
  };

  const cancel = async () => {
    await cancelPinReset();
    router.replace(unlocked ? "/parent" : "/unlock");
  };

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
      {unreachable ? (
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

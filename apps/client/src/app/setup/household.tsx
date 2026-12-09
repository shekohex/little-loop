import { Trans } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../../account/AccountProvider.tsx";
import { Guard } from "../../account/Guard.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { Button } from "../../components/Button.tsx";
import { LanguageToggle } from "../../components/LanguageToggle.tsx";
import { Page } from "../../components/Page.tsx";
import { Problem } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";

/** Setup step 1: an approved adult with no household makes one. */
function CreateHousehold() {
  const backend = useBackend();
  const { setHousehold, signOut } = useAccount();
  const { accounts } = backend.capabilities;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const create = async () => {
    setBusy(true);
    setFailed(false);
    try {
      setHousehold(await backend.household.create());
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <Page
      title={<Trans>Set up your household</Trans>}
      step={1}
      footer={
        <>
          {failed && (
            <Problem>
              {accounts ? (
                <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
              ) : (
                <Trans>We couldn't save that. Try again.</Trans>
              )}
            </Problem>
          )}
          <Button label={<Trans>Create household</Trans>} busy={busy} onPress={create} />
          {accounts && <Button look="quiet" label={<Trans>Sign out</Trans>} onPress={signOut} />}
          <LanguageToggle />
        </>
      }
    >
      <Image
        source={require("../../../assets/images/awake-elephant.png")}
        style={styles.art}
        contentFit="contain"
        alt=""
      />
      <Txt size="screenHeading" weight="heading" role="heading" style={styles.centred}>
        <Trans>Your family library</Trans>
      </Txt>
      <Txt style={styles.centred}>
        {accounts ? (
          <Trans>
            Create a private video library for your family. You'll be one of its parents.
          </Trans>
        ) : (
          <Trans>Create a private video library for your family on this device.</Trans>
        )}
      </Txt>
      {accounts && (
        <View style={styles.note}>
          <Txt size="supporting" style={styles.centred}>
            <Trans>
              Did another parent already set one up? Ask the server owner to add you to it instead.
            </Trans>
          </Txt>
        </View>
      )}
    </Page>
  );
}

export default function HouseholdStep() {
  return (
    <Guard area="household">
      <CreateHousehold />
    </Guard>
  );
}

const styles = StyleSheet.create({
  art: { alignSelf: "center", width: 190, height: 170 },
  centred: { textAlign: "center" },
  note: { padding: spacing.m, borderRadius: radii.control, backgroundColor: colors.surfaceSand },
});

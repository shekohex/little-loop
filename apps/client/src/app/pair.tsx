/**
 * Where a child's device gets access: a code a parent made on their own device.
 * A scanned QR code arrives as `/pair?code=`, and still needs the button, so a
 * link alone never pairs anything.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { deviceNameMaxLength, pairingCodeDigits } from "@littleloop/shared/devices";
import { colors, fontFamily, fontSize, radii, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { useAccount } from "../account/AccountProvider.tsx";
import { forgetHouseholdData } from "../account/forget.ts";
import { forgetRemembered, readRemembered, remember } from "../account/remembered.ts";
import { useBackend } from "../backend/BackendProvider.tsx";
import { ApiError } from "../backend/errors.ts";
import { Button } from "../components/Button.tsx";
import { DefaultServer } from "../components/DefaultServer";
import { Field } from "../components/Field.tsx";
import { GrownUpGate } from "../components/GrownUpGate.tsx";
import { GrownUpsBadge } from "../components/GrownUpsBadge.tsx";
import { Illustrated } from "../components/Illustrated.tsx";
import { LanguageToggle } from "../components/LanguageToggle.tsx";
import { Page } from "../components/Page.tsx";
import { Loading, Problem } from "../components/Status.tsx";
import { Txt } from "../components/Txt.tsx";
import { defaultDeviceName } from "../device/name.ts";
import { devicePlatform } from "../device/platform";
import { art } from "../media/artwork.ts";
import { deviceOwner } from "../pin/owner.ts";
import { hasPin } from "../pin/pin.ts";
import { allowDevicePinReset } from "../pin/reset.ts";

const digitsOnly = (text: string) => text.replace(/\D/g, "").slice(0, pairingCodeDigits);
/** Two groups of four are easier to copy across. */
const grouped = (digits: string) => digits.replace(/^(\d{4})(\d)/, "$1 $2");

type Trouble = "refused" | "limited" | "unreachable";

function PairForm({ revoked }: { revoked: boolean }) {
  const backend = useBackend();
  const { t } = useLingui();
  const router = useRouter();
  const { refresh } = useAccount();
  const { code: scanned } = useLocalSearchParams<{ code?: string }>();
  const short = useWindowDimensions().height < 760;
  const platform = devicePlatform();
  const [code, setCode] = useState(() => digitsOnly(scanned ?? ""));
  const [name, setName] = useState(defaultDeviceName[platform]);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const ready = code.length === pairingCodeDigits && name.trim().length > 0;

  // The app may already be on this page when another code is scanned.
  useEffect(() => {
    if (!scanned) return;
    setCode(digitsOnly(scanned));
    setTrouble(null);
  }, [scanned]);

  const pair = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setTrouble(null);
    try {
      const session = await backend.devices.pair({ code, name: name.trim(), platform });
      const before = await readRemembered();
      if (before?.status !== "paired" || before.device.householdId !== session.householdId) {
        await forgetHouseholdData(backend);
      }
      await remember({ status: "paired", device: session });
      // The code proves a grown-up is here, so a forgotten PIN can be replaced.
      const again = await hasPin(deviceOwner);
      if (again) await allowDevicePinReset();
      await refresh();
      router.replace(again ? "/reset-pin" : "/setup/pin");
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setTrouble(status === 429 ? "limited" : status === 404 ? "refused" : "unreachable");
      setBusy(false);
    }
  };

  const giveUp = async () => {
    // A revoked device that is not a child's after all goes back to the start.
    await forgetRemembered();
    await refresh();
    router.replace("/");
  };

  return (
    <Page
      title={<Trans>Pair this device</Trans>}
      onBack={() => router.replace("/")}
      footer={
        <>
          <Button label={<Trans>Pair</Trans>} busy={busy} disabled={!ready} onPress={pair} />
          {revoked && (
            <Button
              look="quiet"
              label={<Trans>This isn't a child's device</Trans>}
              onPress={giveUp}
            />
          )}
          <DefaultServer />
          <LanguageToggle />
        </>
      }
    >
      <GrownUpsBadge />
      {!short && (
        <Image source={art("paired-devices")} style={styles.picture} contentFit="contain" alt="" />
      )}
      <Txt style={styles.centred}>
        <Trans>
          On your own device, open Settings, then Paired devices, then Pair a device. Type the code
          shown there.
        </Trans>
      </Txt>
      <View style={styles.field}>
        <Txt weight="label">
          <Trans>Pairing code</Trans>
        </Txt>
        <TextInput
          value={grouped(code)}
          onChangeText={(text) => {
            setCode(digitsOnly(text));
            setTrouble(null);
          }}
          onSubmitEditing={pair}
          inputMode="numeric"
          autoComplete="off"
          aria-label={t`Pairing code`}
          style={[styles.code, { fontFamily: fontFamily("latin", "adult", "heading") }]}
        />
      </View>
      <Field
        label={t`Name for this device`}
        value={name}
        onChange={setName}
        maxLength={deviceNameMaxLength}
      />
      {trouble && (
        <Problem>
          {trouble === "refused" ? (
            <Trans>That code didn't work. Make a new one and try again.</Trans>
          ) : trouble === "limited" ? (
            <Trans>Too many wrong codes. Wait ten minutes, then try again.</Trans>
          ) : (
            <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
          )}
        </Problem>
      )}
    </Page>
  );
}

/** A signed-in adult's device is not turned into a child device by a link. */
function SignedIn() {
  const router = useRouter();
  return (
    <Page
      title={<Trans>Pair this device</Trans>}
      onBack={() => router.replace("/")}
      footer={<Button label={<Trans>Go back</Trans>} onPress={() => router.replace("/")} />}
    >
      <Illustrated
        picture="paired-devices"
        title={<Trans>A grown-up is signed in here</Trans>}
        detail={<Trans>Open this code on your child's device instead.</Trans>}
      />
    </Page>
  );
}

/**
 * A device that already is a child's is not paired again by a link or a typed
 * address: that is done by a grown-up, from its settings, behind the PIN.
 */
function AlreadyPaired() {
  const router = useRouter();
  return (
    <Page
      title={<Trans>Pair this device</Trans>}
      onBack={() => router.replace("/")}
      footer={<Button label={<Trans>Go back</Trans>} onPress={() => router.replace("/")} />}
    >
      <Illustrated
        picture="paired-devices"
        title={<Trans>This is already a child's device</Trans>}
        detail={<Trans>A grown-up can change that in Settings, with the PIN.</Trans>}
      />
    </Page>
  );
}

export default function Pair() {
  const { account } = useAccount();
  const router = useRouter();
  if (account.status === "loading") return <Loading />;
  if (account.status === "member") return <SignedIn />;
  if (account.status === "paired") return <AlreadyPaired />;
  // No PIN exists to ask yet, so the grown-up question stands in for it.
  return (
    <GrownUpGate onBack={() => router.replace("/")}>
      <PairForm revoked={account.status === "revoked"} />
    </GrownUpGate>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
  picture: { alignSelf: "center", width: 180, height: 120 },
  field: { gap: spacing.s },
  code: {
    minHeight: 68,
    borderWidth: 1.5,
    borderColor: "#22182740",
    borderRadius: radii.control,
    fontSize: fontSize.screenHeading * 1.25,
    letterSpacing: 4,
    textAlign: "center",
    // Web and native spell left-to-right differently; without it the two
    // halves of the code swap places in Arabic.
    ...((Platform.OS === "web" ? { writingDirection: "ltr" } : { direction: "ltr" }) as object),
    color: colors.textInk,
    backgroundColor: "#FFFFFF",
  },
});

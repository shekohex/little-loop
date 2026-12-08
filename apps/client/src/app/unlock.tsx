import { Plural, Trans } from "@lingui/react/macro";
import { Image } from "expo-image";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useAccount } from "../account/AccountProvider.tsx";
import { Guard } from "../account/Guard.tsx";
import { Button } from "../components/Button.tsx";
import { GrownUpsBadge } from "../components/GrownUpsBadge.tsx";
import { Page } from "../components/Page.tsx";
import { PinPad } from "../components/PinPad.tsx";
import { Problem } from "../components/Status.tsx";
import { Txt } from "../components/Txt.tsx";
import { stagedLink } from "../importing/staged.ts";
import { deviceOwner } from "../pin/owner.ts";
import { checkPin, pinLength, pinLockedUntil } from "../pin/pin.ts";
import { useSecondsUntil } from "../pin/useSecondsUntil.ts";

/** Screen 21: the way from child mode to the grown-ups' screens. */
function ParentUnlock({ owner }: { owner: string }) {
  const router = useRouter();
  const { unlock } = useAccount();
  const short = useWindowDimensions().height < 760;
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const wait = useSecondsUntil(lockedUntil);

  useEffect(() => {
    void pinLockedUntil(owner).then(setLockedUntil);
  }, [owner]);

  const enter = async (next: string) => {
    setValue(next);
    if (next.length < pinLength) return;
    setBusy(true);
    const result = await checkPin(owner, next);
    setBusy(false);
    if (result.ok) return unlock();
    setValue("");
    setAttemptsLeft(result.attemptsLeft);
    setLockedUntil(result.lockedUntil);
  };

  return (
    <Page
      title={<Trans>Parent unlock</Trans>}
      onBack={() => {
        // Turning back here also says no to a link that was waiting.
        void stagedLink.drop();
        router.replace("/albums");
      }}
      footer={
        <Button
          look="quiet"
          label={<Trans>Forgot PIN?</Trans>}
          onPress={() => router.push("/reset-pin")}
        />
      }
    >
      <GrownUpsBadge />
      {!short && (
        <View style={styles.scene}>
          <Image
            source={require("../../assets/images/awake-elephant.png")}
            style={styles.elephant}
            contentFit="contain"
            alt=""
          />
          <Image
            source={require("../../assets/images/first-library-books.png")}
            style={styles.books}
            contentFit="contain"
            alt=""
          />
        </View>
      )}
      <Txt size="childLabel" weight="heading" role="heading" style={styles.centred}>
        <Trans>Enter your parent PIN</Trans>
      </Txt>
      {wait > 0 ? (
        <Problem>
          <Plural
            value={wait}
            one="Too many wrong tries. Wait # second."
            other="Too many wrong tries. Wait # seconds."
          />
        </Problem>
      ) : (
        attemptsLeft !== null && (
          <View>
            <Problem>
              <Trans>That PIN isn't right.</Trans>
            </Problem>
            {attemptsLeft > 0 && (
              <Txt size="supporting" style={styles.centred}>
                <Plural value={attemptsLeft} one="# try left." other="# tries left." />
              </Txt>
            )}
          </View>
        )
      )}
      <PinPad value={value} onChange={enter} disabled={busy || wait > 0} />
    </Page>
  );
}

function Unlock() {
  const { account, unlocked } = useAccount();
  // Only known destinations: the address bar is not trusted with more.
  const { next } = useLocalSearchParams<{ next?: string }>();
  if (account.status === "paired") {
    if (!account.hasPin) return <Redirect href="/setup/pin" />;
    if (!unlocked) return <ParentUnlock owner={deviceOwner} />;
    return <Redirect href={next === "/viewing-time" ? next : "/settings"} />;
  }
  if (account.status !== "member") return <Redirect href="/" />;
  if (!unlocked) return <ParentUnlock owner={account.member.userId} />;
  const known =
    next === "/admin" ||
    next === "/admin/users" ||
    next === "/admin/libraries" ||
    next === "/admin/imports" ||
    next === "/admin/audit" ||
    next === "/viewing-time" ||
    next === "/import-link";
  return <Redirect href={known ? next : "/parent"} />;
}

export default function UnlockScreen() {
  return (
    <Guard area="onboarded">
      <Unlock />
    </Guard>
  );
}

const styles = StyleSheet.create({
  scene: { flexDirection: "row", justifyContent: "center", alignItems: "flex-end" },
  elephant: { width: 150, height: 134 },
  books: { width: 100, height: 88 },
  centred: { textAlign: "center" },
});

import { Plural, Trans } from "@lingui/react/macro";
import { Image } from "expo-image";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useAccount } from "../account/AccountProvider.tsx";
import { Guard } from "../account/Guard.tsx";
import { Button } from "../components/Button.tsx";
import { GrownUpsBadge } from "../components/GrownUpsBadge.tsx";
import { Page } from "../components/Page.tsx";
import { PinPad, type Verdict } from "../components/PinPad.tsx";
import { Problem } from "../components/Status.tsx";
import { Txt } from "../components/Txt.tsx";
import { stagedLink } from "../importing/staged.ts";
import { useMotion } from "../motion/MotionProvider.tsx";
import { deviceOwner } from "../pin/owner.ts";
import { checkPin, pinLength, pinLockedUntil } from "../pin/pin.ts";
import { useSecondsUntil } from "../pin/useSecondsUntil.ts";
import { Sprite } from "../sprites/Sprite.tsx";

const reactions = ["mascot.idle", "pin.wrong", "pin.success"] as const;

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
  const { mascot } = useMotion();
  const [result, setResult] = useState<Verdict>(null);
  /** The elephant's reaction, which outlasts the shake. */
  const [mood, setMood] = useState<{ result: Verdict; turn: number }>({ result: null, turn: 0 });
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(later.current), []);
  const face = short ? 96 : 150;
  const shown =
    mood.result === "right" ? "pin.success" : mood.result === "wrong" ? "pin.wrong" : "mascot.idle";

  useEffect(() => {
    void pinLockedUntil(owner).then(setLockedUntil);
  }, [owner]);

  const enter = async (next: string) => {
    setValue(next);
    setMood((last) => (last.result ? { result: null, turn: last.turn + 1 } : last));
    if (next.length < pinLength) return;
    setBusy(true);
    const checked = await checkPin(owner, next);
    const verdict = checked.ok ? "right" : "wrong";
    setResult(verdict);
    setMood((last) => ({ result: verdict, turn: last.turn + 1 }));
    setAttemptsLeft(checked.ok ? null : checked.attemptsLeft);
    if (!checked.ok) setLockedUntil(checked.lockedUntil);
    // Long enough to be seen, then on with it.
    later.current = setTimeout(
      () => {
        if (checked.ok) return void unlock();
        setValue("");
        setResult(null);
        setBusy(false);
      },
      checked.ok ? (mascot ? 900 : 250) : 500,
    );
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
      <View style={styles.scene}>
        <View style={{ width: face, height: face }}>
          {reactions.map((slot) => (
            <Sprite
              // Each stays loaded, and starts over when its turn comes again.
              key={slot === shown ? `${slot}:${mood.turn}` : slot}
              slot={slot}
              size={face}
              waiting={slot !== shown}
              style={styles.reaction}
            />
          ))}
        </View>
        {!short && (
          <Image
            source={require("../../assets/images/first-library-books.png")}
            style={styles.books}
            contentFit="contain"
            alt=""
          />
        )}
      </View>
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
      <PinPad value={value} onChange={enter} disabled={busy || wait > 0} result={result} />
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
    next === "/admin/sprites" ||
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
  books: { width: 100, height: 88 },
  reaction: { position: "absolute" },
  centred: { textAlign: "center" },
});

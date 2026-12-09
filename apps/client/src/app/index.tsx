import { Trans, useLingui } from "@lingui/react/macro";
import { colors, fontSize, fonts, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Svg, { Ellipse } from "react-native-svg";
import { useAccount } from "../account/AccountProvider.tsx";
import { homeFor } from "../account/Guard.tsx";
import { useBackend } from "../backend/BackendProvider.tsx";
import {
  canKeepOnDevice,
  chooseBackendMode,
  hasChosenMode,
  keepOnDevice,
  leaveLanMode,
  manageChildDevice,
  switchBackendMode,
} from "../backend/mode";
import type { SignInRefusal } from "../backend/types.ts";
import { setupPath } from "../child/setupPath.ts";
import { Button } from "../components/Button.tsx";
import { ChildNotice } from "../components/ChildNotice.tsx";
import { DefaultServer } from "../components/DefaultServer";
import { GoogleMark } from "../components/GoogleMark.tsx";
import { passedGrownUpGate, passGrownUpGate } from "../components/GrownUpGate.tsx";
import { GrownUpQuestion } from "../components/GrownUpQuestion.tsx";
import { Icon } from "../components/Icon.tsx";
import { LanguageToggle } from "../components/LanguageToggle.tsx";
import { ModeCard } from "../components/ModeCard.tsx";
import { Screen } from "../components/Screen.tsx";
import { ServerAddressGate } from "../components/ServerAddressGate.tsx";
import { SignInRefused } from "../components/SignInRefused.tsx";
import { Loading, Problem } from "../components/Status.tsx";
import { Txt } from "../components/Txt.tsx";
import { isStore } from "../config/flavor.ts";

/** Screen 01: an adult keeps everything on this device, or signs in to a server with Google. */
function Welcome() {
  const { session, capabilities, mode, server } = useBackend();
  const { t } = useLingui();
  const router = useRouter();
  const { account, refresh, signOut } = useAccount();
  // Better Auth returns here with `?error=` when sign-in is refused.
  const { error } = useLocalSearchParams<{ error?: string }>();
  // A phone browser with its toolbars is much shorter than the installed app.
  const short = useWindowDimensions().height < 760;
  const [busy, setBusy] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const [refused, setRefused] = useState<SignInRefusal | null>(null);
  const email = account.status === "notApproved" ? account.email : null;
  // Where Google already said something, or a server was chosen (here before, or from
  // Settings), there is no choice left to make: only the way back to this screen.
  const [chosen, setChosen] = useState<"device" | "server" | null>(
    email || error || (mode === "self-hosted" && hasChosenMode()) ? "server" : null,
  );
  const choosing = canKeepOnDevice && chosen !== "server" && mode !== "lan";
  // Every grown-up path starts with the grown-up question, once per ten minutes.
  const [asking, setAsking] = useState<(() => void) | null>(null);
  const gated = (action: () => void) => () => {
    if (passedGrownUpGate()) action();
    else setAsking(() => action);
  };

  // A child's device whose grown-up just gave the family server's address: on to the code.
  const addressed = mode === "self-hosted" && server.origin !== "";
  useEffect(() => {
    if (!addressed) return;
    void setupPath.get().then(async (path) => {
      if (path !== "server") return;
      await setupPath.clear();
      router.push("/pair");
    });
  }, [addressed, router]);

  const manage = async () => {
    setBusy(true);
    await setupPath.clear();
    await manageChildDevice();
  };

  const keep = async () => {
    setChosen("device");
    setBusy(true);
    await setupPath.clear();
    await keepOnDevice();
  };

  /**
   * With no server of its own to pair with, the grown-up first says how the
   * child's device will be managed. Otherwise it is paired with the server.
   */
  const childDevice = () => {
    if (canKeepOnDevice && !server.origin) router.push("/child-device");
    else void chooseServer(() => router.push("/pair"));
  };

  /** Only now does this install start talking to a server. */
  const chooseServer = async (next: () => void) => {
    setBusy(true);
    await setupPath.clear();
    await chooseBackendMode("self-hosted");
    // The store build has no server of its own: the app starts again on the address screen.
    if (isStore && !server.origin) return void (await switchBackendMode("self-hosted"));
    await refresh();
    setBusy(false);
    next();
  };

  const signIn = async () => {
    setBusy(true);
    setUnreachable(false);
    setRefused(null);
    const result = await session.signInWithGoogle();
    if (result === "unreachable") {
      setUnreachable(true);
    } else if (result === "started") {
      // The web page has left by now; Android carries on here.
      await refresh();
    } else {
      setRefused(result);
    }
    setBusy(false);
  };

  const problem =
    unreachable || account.status === "unreachable"
      ? t`We couldn't reach the server. Check your connection and try again.`
      : email || error === "account_not_approved"
        ? t`This Google account isn't approved for this server. Ask its owner to add you.`
        : error
          ? t`Sign-in didn't finish. Please try again.`
          : null;

  // The store build asks for the server's address before anything else is shown or sent.
  if (isStore && mode === "self-hosted" && hasChosenMode() && !server.origin) {
    return <ServerAddressGate />;
  }

  if (asking) {
    return (
      <GrownUpQuestion
        onBack={() => setAsking(null)}
        reason={<Trans>Answer this to continue. The next steps are for grown-ups.</Trans>}
        onPass={() => {
          const next = asking;
          passGrownUpGate();
          setAsking(null);
          next();
        }}
      />
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={[styles.content, short && styles.contentShort]}>
        <View style={styles.brand}>
          <Image
            source={require("../../assets/images/logo.png")}
            style={[styles.logo, (short || choosing) && styles.logoShort]}
            alt=""
          />
          <Text role="heading" style={styles.wordmark}>
            LittleLoop
          </Text>
          {!choosing && (
            <Txt size="childLabel" style={styles.centred}>
              <Trans>Private, parent-curated educational short videos for your child.</Trans>
            </Txt>
          )}
        </View>

        {!choosing && (
          <View style={styles.scene}>
            <Svg width={280} height={40} style={styles.ground}>
              <Ellipse cx={140} cy={20} rx={140} ry={20} fill={colors.brandButter} opacity={0.35} />
            </Svg>
            <Image
              source={require("../../assets/images/awake-elephant.png")}
              style={short ? styles.elephantShort : styles.elephant}
              contentFit="contain"
              alt=""
            />
          </View>
        )}

        <View style={styles.actions}>
          {!choosing &&
            mode !== "lan" &&
            (refused ? (
              <SignInRefused reason={refused} />
            ) : (
              problem && <Problem>{problem}</Problem>
            ))}
          {mode === "lan" ? (
            <>
              <Txt style={styles.centred}>
                <Trans>
                  Pair this phone with your child's device over your home Wi-Fi to add videos and
                  change settings from here.
                </Trans>
              </Txt>
              <Button
                label={<Trans>Pair with my child's device</Trans>}
                icon={(color) => <Icon name="tablet" color={color} />}
                onPress={() => router.push("/lan-pair")}
              />
              <Button
                look="quiet"
                label={<Trans>Back</Trans>}
                disabled={busy}
                onPress={() => {
                  setBusy(true);
                  void leaveLanMode();
                }}
              />
            </>
          ) : choosing ? (
            <>
              <View style={styles.askHead}>
                <Txt size="screenHeading" weight="heading" role="heading" style={styles.centred}>
                  <Trans>Where should your videos live?</Trans>
                </Txt>
                <Txt size="supporting" style={styles.centred}>
                  <Trans>
                    For grown-ups. You can change this later in Settings, and nothing is deleted
                    when you do.
                  </Trans>
                </Txt>
              </View>
              <ModeCard
                picture="empty-child-mode"
                tag={<Trans>Recommended</Trans>}
                title={<Trans>Keep everything on this device</Trans>}
                detail={<Trans>No account and no internet needed. Your videos stay here.</Trans>}
                busy={busy}
                onPress={gated(keep)}
              />
              <ModeCard
                picture="paired-devices"
                title={<Trans>Manage my child's device</Trans>}
                detail={
                  <Trans>
                    Use this phone to add videos and set limits on your child's tablet or phone,
                    over your home Wi-Fi.
                  </Trans>
                }
                busy={busy}
                onPress={gated(manage)}
              />
              <ModeCard
                picture="settings"
                title={<Trans>Connect to my own server</Trans>}
                detail={<Trans>Sign in to a LittleLoop server that you or your family run.</Trans>}
                busy={busy}
                onPress={gated(() => void chooseServer(() => setChosen("server")))}
              />
              <ModeCard
                picture="offline"
                tag={<Trans>Coming soon</Trans>}
                title={<Trans>Cloud</Trans>}
                detail={<Trans>We would keep it for you. Not available yet.</Trans>}
                disabled
              />
            </>
          ) : email ? (
            <>
              <Txt style={styles.centred}>
                <Trans>Signed in as {email}</Trans>
              </Txt>
              <Button label={<Trans>Sign out</Trans>} onPress={signOut} />
            </>
          ) : account.status === "unreachable" ? (
            <Button label={<Trans>Try again</Trans>} onPress={refresh} />
          ) : (
            <Button
              label={<Trans>Continue with Google</Trans>}
              icon={() => <GoogleMark />}
              busy={busy}
              // Google sign-in is the grown-up's: ask first, unless they just answered.
              onPress={gated(() => void signIn())}
            />
          )}
          {canKeepOnDevice && mode !== "lan" && !choosing && !email && !busy && (
            <Button
              look="quiet"
              label={<Trans>Back</Trans>}
              onPress={() => {
                setChosen(null);
                setUnreachable(false);
                setRefused(null);
              }}
            />
          )}
          {!email && mode !== "lan" && capabilities.linkPairing && (
            <View style={choosing ? styles.childPath : undefined}>
              {choosing && (
                <Txt size="supporting" style={styles.centred}>
                  <Trans>Is this your child's own device?</Trans>
                </Txt>
              )}
              <Button
                look={choosing ? "outline" : "quiet"}
                label={<Trans>This is a child's device</Trans>}
                icon={choosing ? (color) => <Icon name="tablet" color={color} /> : undefined}
                disabled={busy}
                onPress={gated(childDevice)}
              />
            </View>
          )}
          <DefaultServer />
          <LanguageToggle />
        </View>
      </ScrollView>
    </Screen>
  );
}

/** A device whose access was taken away. Calm: the child may be the one looking. */
function PairAgain() {
  const router = useRouter();
  return (
    <Screen>
      <ChildNotice
        picture="pending-access"
        title={<Trans>Let's ask a grown-up</Trans>}
        detail={<Trans>This device needs to be paired again before videos can play.</Trans>}
      >
        <Button
          look="outline"
          label={<Trans>For grown-ups</Trans>}
          icon={(color) => <Icon name="lockKeyhole" color={color} />}
          onPress={() => router.push("/pair")}
        />
      </ChildNotice>
    </Screen>
  );
}

export default function Index() {
  const { account } = useAccount();
  if (account.status === "loading") return <Loading />;
  if (account.status === "revoked") return <PairAgain />;
  if (account.status === "member" || account.status === "paired") {
    return <Redirect href={homeFor(account)} />;
  }
  return <Welcome />;
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: "space-between", padding: spacing.xl, gap: spacing.xl },
  contentShort: { padding: spacing.l, gap: spacing.s },
  brand: { alignItems: "center", gap: spacing.m },
  logo: { width: 180, height: 180, borderRadius: 40 },
  logoShort: { width: 112, height: 112, borderRadius: 26 },
  wordmark: {
    fontFamily: fonts.wordmark,
    fontSize: fontSize.screenHeading * 2,
    lineHeight: fontSize.screenHeading * 2.5,
    color: colors.brandPlum,
  },
  centred: { alignSelf: "center", textAlign: "center", maxWidth: 300 },
  askHead: { gap: spacing.xs, alignItems: "center" },
  childPath: { gap: spacing.xs, marginTop: spacing.s },
  scene: { alignItems: "center", justifyContent: "flex-end" },
  ground: { position: "absolute", bottom: 0 },
  elephant: { width: 230, height: 205 },
  elephantShort: { width: 168, height: 150 },
  actions: { alignItems: "stretch", gap: spacing.l },
});

import { Trans, useLingui } from "@lingui/react/macro";
import { colors, fontSize, fonts, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Svg, { Ellipse } from "react-native-svg";
import { useAccount } from "../account/AccountProvider.tsx";
import { homeFor } from "../account/Guard.tsx";
import { useBackend } from "../backend/BackendProvider.tsx";
import { Button } from "../components/Button.tsx";
import { ChildNotice } from "../components/ChildNotice.tsx";
import { DefaultServer } from "../components/DefaultServer";
import { GoogleMark } from "../components/GoogleMark.tsx";
import { Icon } from "../components/Icon.tsx";
import { LanguageToggle } from "../components/LanguageToggle.tsx";
import { Screen } from "../components/Screen.tsx";
import { Loading, Problem } from "../components/Status.tsx";
import { Txt } from "../components/Txt.tsx";

/** Screen 01: the only way in for an adult is an approved Google account. */
function Welcome() {
  const { session, capabilities } = useBackend();
  const { t } = useLingui();
  const router = useRouter();
  const { account, refresh, signOut } = useAccount();
  // Better Auth returns here with `?error=` when sign-in is refused.
  const { error } = useLocalSearchParams<{ error?: string }>();
  // A phone browser with its toolbars is much shorter than the installed app.
  const short = useWindowDimensions().height < 760;
  const [busy, setBusy] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const email = account.status === "notApproved" ? account.email : null;

  const signIn = async () => {
    setBusy(true);
    setUnreachable(false);
    if ((await session.signInWithGoogle()) === "unreachable") {
      setUnreachable(true);
    } else {
      // The web page has left by now; Android carries on here.
      await refresh();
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

  return (
    <Screen>
      <ScrollView contentContainerStyle={[styles.content, short && styles.contentShort]}>
        <View style={styles.brand}>
          <Image
            source={require("../../assets/images/logo.png")}
            style={[styles.logo, short && styles.logoShort]}
            alt=""
          />
          <Text role="heading" style={styles.wordmark}>
            LittleLoop
          </Text>
          <Txt size="childLabel" style={styles.centred}>
            <Trans>Private, parent-curated educational short videos for your child.</Trans>
          </Txt>
        </View>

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

        <View style={styles.actions}>
          {problem && <Problem>{problem}</Problem>}
          {email ? (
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
              onPress={signIn}
            />
          )}
          {!email && capabilities.linkPairing && (
            <Button
              look="quiet"
              label={<Trans>This is a child's device</Trans>}
              onPress={() => router.push("/pair")}
            />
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
  scene: { alignItems: "center", justifyContent: "flex-end" },
  ground: { position: "absolute", bottom: 0 },
  elephant: { width: 230, height: 205 },
  elephantShort: { width: 168, height: 150 },
  actions: { alignItems: "stretch", gap: spacing.l },
});

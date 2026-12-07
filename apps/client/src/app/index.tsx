import { Trans, useLingui } from "@lingui/react/macro";
import { colors, fontSize, fonts, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Ellipse } from "react-native-svg";
import { authClient } from "../auth/client";
import { GoogleMark } from "../components/GoogleMark.tsx";
import { LanguageToggle } from "../components/LanguageToggle.tsx";
import { Screen } from "../components/Screen.tsx";
import { Txt } from "../components/Txt.tsx";

/** Screen 01: the only way in for an adult is an approved Google account. */
export default function Welcome() {
  const { t } = useLingui();
  const router = useRouter();
  // Better Auth returns here with `?error=` when sign-in is refused.
  const { error } = useLocalSearchParams<{ error?: string }>();
  const session = authClient.useSession();
  // A phone browser with its toolbars is much shorter than the installed app.
  const short = useWindowDimensions().height < 760;
  const [busy, setBusy] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const email = session.data?.user.email;

  const signIn = async () => {
    setBusy(true);
    setUnreachable(false);
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: "/",
      errorCallbackURL: "/",
    });
    // On success the browser is already leaving for Google.
    if (result.error) {
      setUnreachable(true);
      setBusy(false);
    }
  };

  const problem = unreachable
    ? t`We couldn't reach the server. Check your connection and try again.`
    : error === "account_not_approved"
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
          <Txt size="childLabel" style={styles.centered}>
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
          {problem && (
            <Txt role="alert" weight="label" color={colors.alertCoral} style={styles.centered}>
              {problem}
            </Txt>
          )}
          {email ? (
            <>
              <Txt style={styles.centered}>
                <Trans>Signed in as {email}</Trans>
              </Txt>
              <Pressable
                role="button"
                style={styles.primary}
                onPress={() => router.push("/albums")}
              >
                <Txt size="childLabel" weight="label" color={colors.onPlum}>
                  <Trans>Open albums</Trans>
                </Txt>
              </Pressable>
              <Pressable role="button" style={styles.quiet} onPress={() => authClient.signOut()}>
                <Txt weight="label">
                  <Trans>Sign out</Trans>
                </Txt>
              </Pressable>
            </>
          ) : (
            <Pressable
              role="button"
              style={styles.primary}
              disabled={busy || session.isPending}
              onPress={signIn}
            >
              {busy ? <ActivityIndicator color={colors.onPlum} /> : <GoogleMark />}
              <Txt size="childLabel" weight="label" color={colors.onPlum}>
                <Trans>Continue with Google</Trans>
              </Txt>
            </Pressable>
          )}
          <LanguageToggle />
        </View>
      </ScrollView>
    </Screen>
  );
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
  centered: { textAlign: "center", maxWidth: 300 },
  scene: { alignItems: "center", justifyContent: "flex-end" },
  ground: { position: "absolute", bottom: 0 },
  elephant: { width: 230, height: 205 },
  elephantShort: { width: 168, height: 150 },
  actions: { alignItems: "stretch", gap: spacing.l },
  primary: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.m,
    paddingHorizontal: spacing.l,
    borderRadius: radii.card,
    backgroundColor: colors.brandPlum,
  },
  quiet: { minHeight: touchTarget.minimum, alignItems: "center", justifyContent: "center" },
});

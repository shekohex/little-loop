import { Trans } from "@lingui/react/macro";
import { colors, fontSize, fonts, radii, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useAccount } from "../../account/AccountProvider.tsx";
import { useMember } from "../../account/Guard.tsx";
import { Avatar, useAvatarName } from "../../components/Avatar.tsx";
import { Button } from "../../components/Button.tsx";
import { Icon } from "../../components/Icon.tsx";
import { LanguageToggle } from "../../components/LanguageToggle.tsx";
import { Screen } from "../../components/Screen.tsx";
import { Txt } from "../../components/Txt.tsx";

/** Screen 04: the parent home while the library has nothing in it. */
export default function ParentHome() {
  const router = useRouter();
  const { member, household } = useMember();
  const { signOut } = useAccount();
  const avatarName = useAvatarName();
  const child = household?.child;
  const { email } = member;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Text role="heading" style={styles.wordmark}>
          LittleLoop
        </Text>

        <View style={styles.scene}>
          <Image
            source={require("../../../assets/images/awake-elephant.png")}
            style={styles.elephant}
            contentFit="contain"
            alt=""
          />
          <Image
            source={require("../../../assets/images/first-library-books.png")}
            style={styles.books}
            contentFit="contain"
            alt=""
          />
        </View>

        <Txt size="screenHeading" weight="heading" role="heading" style={styles.centred}>
          <Trans>Your library is empty</Trans>
        </Txt>
        <Txt style={styles.centred}>
          <Trans>Add private, educational short videos for your child to explore.</Trans>
        </Txt>

        <Button
          label={<Trans>Add a video</Trans>}
          icon={(color) => <Icon name="plus" color={color} />}
          onPress={() => router.push("/add-video")}
        />
        <Button
          look="outline"
          label={<Trans>Create an album</Trans>}
          icon={(color) => <Icon name="folderOpen" color={color} />}
          onPress={() => router.push("/create-album")}
        />
        <Button
          look="mint"
          label={<Trans>Enter child mode</Trans>}
          icon={(color) => <Icon name="play" color={color} />}
          // Child mode locks parent controls as it opens.
          onPress={() => router.replace("/albums")}
        />

        <View style={styles.footer}>
          {child && (
            <View style={styles.child}>
              <Avatar name={child.avatar} size={40} />
              <Txt weight="label">{child.name ?? avatarName(child.avatar)}</Txt>
            </View>
          )}
          <Txt size="supporting" style={styles.centred}>
            <Trans>Signed in as {email}</Trans>
          </Txt>
          <View style={styles.links}>
            <Button
              look="quiet"
              label={<Trans>Change PIN</Trans>}
              onPress={() => router.push("/reset-pin")}
            />
            <Button look="quiet" label={<Trans>Sign out</Trans>} onPress={signOut} />
          </View>
          {member.isServerAdmin && (
            <Button
              look="quiet"
              label={<Trans>Server admin</Trans>}
              onPress={() => router.push("/admin")}
            />
          )}
          <LanguageToggle />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.xl, gap: spacing.m },
  wordmark: {
    textAlign: "center",
    fontFamily: fonts.wordmark,
    fontSize: fontSize.screenHeading,
    color: colors.brandPlum,
  },
  scene: { flexDirection: "row", justifyContent: "center", alignItems: "flex-end" },
  elephant: { width: 160, height: 142 },
  books: { width: 112, height: 99 },
  centred: { textAlign: "center" },
  footer: { marginTop: "auto", paddingTop: spacing.l, gap: spacing.xs },
  child: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingEnd: spacing.l,
    padding: spacing.xs,
    borderRadius: radii.card * 2,
    backgroundColor: colors.surfaceSand,
  },
  links: { flexDirection: "row", justifyContent: "center", gap: spacing.l },
});

import { Plural, Trans } from "@lingui/react/macro";
import type { Overview } from "@littleloop/shared";
import { colors, fontSize, fonts, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { type ReactNode, useCallback } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useMember } from "../../account/Guard.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { setupPath } from "../../child/setupPath.ts";
import { useChildren } from "../../children/ChildrenProvider.tsx";
import { AddingNotice } from "../../components/AddingNotice.tsx";
import { Avatar, useAvatarName } from "../../components/Avatar.tsx";
import { Button } from "../../components/Button.tsx";
import { ChildSwitcher } from "../../components/ChildSwitcher.tsx";
import { EnterChildModeButton } from "../../components/EnterChildModeButton.tsx";
import { Icon, type IconName } from "../../components/Icon.tsx";
import { Illustrated } from "../../components/Illustrated.tsx";
import { LanSyncNote } from "../../components/LanSyncNote.tsx";
import { ParentTabs } from "../../components/ParentTabs.tsx";
import { Screen } from "../../components/Screen.tsx";
import { Loading, Unreachable } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { UpdateNotice } from "../../components/UpdateNotice.tsx";
import { FreeNotice } from "../../entitlement/FreeNotice.tsx";
import { ImportLinkButton, ImportsNotice } from "../../importing/ImportEntry.tsx";
import { art } from "../../media/artwork.ts";
import { bytes } from "../../media/format.ts";
import { useLoad } from "../../media/useLoad.ts";

function Count({ icon, value, label }: { icon: IconName; value: string; label: ReactNode }) {
  return (
    <View style={styles.count}>
      <Icon name={icon} color={colors.brandPlum} />
      <Txt size="screenHeading" weight="heading">
        {value}
      </Txt>
      <Txt size="supporting" weight="label" style={styles.centred}>
        {label}
      </Txt>
    </View>
  );
}

/** Household numbers only. Nothing is recorded about what a child watched. */
function Counts({ overview }: { overview: Overview }) {
  return (
    <View style={styles.counts}>
      <Count icon="play" value={String(overview.published)} label={<Trans>Published</Trans>} />
      <Count icon="pencil" value={String(overview.draft)} label={<Trans>Drafts</Trans>} />
      <Count icon="folders" value={String(overview.albums)} label={<Trans>Albums</Trans>} />
      <Count icon="hardDrive" value={bytes(overview.storageBytes)} label={<Trans>Used</Trans>} />
    </View>
  );
}

/** Screen 09, and screen 04 while the library has nothing in it. */
export default function ParentHome() {
  const backend = useBackend();
  const router = useRouter();
  const { household } = useMember();
  const avatarName = useAvatarName();
  const { several } = useChildren();
  // With several children the switcher above already names them.
  const child = several ? null : household?.child;
  const { data, error, reload } = useLoad(
    () => backend.household.overview(household?.id ?? ""),
    (overview) => (overview.processing > 0 ? 3000 : null),
  );
  // Setup that began as "a child's device, managed from a parent's phone" ends on the
  // screen with the code. That screen forgets the choice, so this happens once.
  useFocusEffect(
    useCallback(() => {
      void setupPath.get().then((path) => {
        if (path === "wifi" && backend.capabilities.lanHost) router.push("/lan-host");
      });
    }, [backend, router]),
  );

  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  const videos = data.published + data.draft + data.hidden + data.processing + data.failed;
  const { processing, failed } = data;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.brand}>
          <Image source={require("../../../assets/images/logo.png")} style={styles.logo} alt="" />
          <Text role="heading" style={styles.wordmark}>
            LittleLoop
          </Text>
        </View>

        <UpdateNotice />
        <FreeNotice />
        <LanSyncNote />
        <ChildSwitcher />

        {videos === 0 ? (
          <Illustrated
            picture="empty-library"
            title={<Trans>Your library is empty</Trans>}
            detail={<Trans>Add private, educational short videos for your child to explore.</Trans>}
          />
        ) : (
          <View style={styles.hello}>
            <View style={styles.greeting}>
              <Txt size="screenHeading" weight="heading" role="heading">
                <Trans>Hi there!</Trans>
              </Txt>
              <Txt>
                <Trans>Your curated learning space</Trans>
              </Txt>
            </View>
            <Image
              source={art("awake-elephant")}
              style={styles.mascot}
              contentFit="contain"
              alt=""
            />
          </View>
        )}

        <Counts overview={data} />

        {processing + failed > 0 && (
          <Pressable role="button" style={styles.notice} onPress={() => router.push("/library")}>
            <Icon name={failed > 0 ? "alert" : "film"} />
            <View style={styles.greeting}>
              {processing > 0 && (
                <Txt weight="label">
                  <Plural
                    value={processing}
                    one="# video is being prepared"
                    other="# videos are being prepared"
                  />
                </Txt>
              )}
              {failed > 0 && (
                <Txt weight="label">
                  <Plural
                    value={failed}
                    one="# video could not be added"
                    other="# videos could not be added"
                  />
                </Txt>
              )}
            </View>
          </Pressable>
        )}

        <AddingNotice />

        <ImportsNotice notice={styles.notice} />

        <Button
          label={<Trans>Add a video</Trans>}
          icon={(color) => <Icon name="plus" color={color} />}
          onPress={() => router.push("/add-video")}
        />
        <ImportLinkButton look="outline" />
        <Button
          look="outline"
          label={<Trans>Create an album</Trans>}
          icon={(color) => <Icon name="folderOpen" color={color} />}
          onPress={() => router.push("/create-album")}
        />
        {backend.capabilities.childMode && <EnterChildModeButton />}

        {child && (
          <View style={styles.child}>
            <Avatar name={child.avatar} size={40} />
            <Txt weight="label">{child.name ?? avatarName(child.avatar)}</Txt>
          </View>
        )}
      </ScrollView>
      <ParentTabs current="home" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.xl, gap: spacing.m },
  brand: { flexDirection: "row", alignItems: "center", gap: spacing.s },
  logo: { width: 44, height: 44, borderRadius: radii.control },
  wordmark: {
    fontFamily: fonts.wordmark,
    fontSize: fontSize.screenHeading,
    color: colors.brandPlum,
  },
  hello: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  greeting: { flex: 1 },
  mascot: { width: 120, height: 106 },
  counts: { flexDirection: "row", gap: spacing.s },
  count: {
    flex: 1,
    alignItems: "center",
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182714",
  },
  notice: {
    minHeight: touchTarget.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceLavender,
  },
  centred: { textAlign: "center" },
  child: {
    marginTop: "auto",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingEnd: spacing.l,
    padding: spacing.xs,
    borderRadius: radii.card * 2,
    backgroundColor: colors.surfaceSand,
  },
});

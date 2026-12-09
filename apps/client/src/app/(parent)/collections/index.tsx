import { Plural, Trans } from "@lingui/react/macro";
import type { AlbumSummary } from "@littleloop/shared";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useMember } from "../../../account/Guard.tsx";
import { useBackend } from "../../../backend/BackendProvider.tsx";
import { Button } from "../../../components/Button.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { ParentTabs } from "../../../components/ParentTabs.tsx";
import { Screen } from "../../../components/Screen.tsx";
import { Loading, Unreachable } from "../../../components/Status.tsx";
import { Txt } from "../../../components/Txt.tsx";
import { useLocale } from "../../../locale/LocaleProvider.tsx";
import { albumArt } from "../../../media/artwork.ts";
import { albumLabel } from "../../../media/format.ts";
import { useLoad } from "../../../media/useLoad.ts";

function Row({ album }: { album: AlbumSummary }) {
  const router = useRouter();
  const { locale, isRtl } = useLocale();
  const label = albumLabel(album, locale);
  const { videoCount, publishedCount } = album;
  return (
    <Pressable
      role="button"
      aria-label={label}
      onPress={() => router.push({ pathname: "/collections/[key]", params: { key: album.key } })}
      style={styles.row}
    >
      <Image source={albumArt(album.artwork)} style={styles.art} contentFit="contain" alt="" />
      <View style={styles.about}>
        <Txt size="childLabel" weight="heading">
          {label}
        </Txt>
        <Txt size="supporting">
          <Plural value={videoCount} one="# video" other="# videos" /> ·{" "}
          <Plural value={publishedCount} one="# published" other="# published" />
        </Txt>
      </View>
      <Icon name={isRtl ? "chevronLeft" : "chevronRight"} />
    </Pressable>
  );
}

export default function Albums() {
  const backend = useBackend();
  const { household } = useMember();
  const router = useRouter();
  const { data, error, reload } = useLoad(() => backend.library.albums(household?.id ?? ""));

  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Txt size="screenHeading" weight="heading" role="heading">
          <Trans>Albums</Trans>
        </Txt>
        <Txt size="supporting">
          <Trans>Your child sees an album once something in it is published.</Trans>
        </Txt>
        {data.map((album) => (
          <Row key={album.key} album={album} />
        ))}
        <Button
          label={<Trans>Create an album</Trans>}
          icon={(color) => <Icon name="plus" color={color} />}
          onPress={() => router.push("/create-album")}
        />
      </ScrollView>
      <ParentTabs current="albums" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.l, gap: spacing.m },
  row: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182714",
    backgroundColor: colors.surfaceCream,
  },
  art: { width: 80, height: 70 },
  about: { flex: 1 },
});

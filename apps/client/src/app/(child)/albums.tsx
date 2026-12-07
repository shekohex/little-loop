import { Trans, useLingui } from "@lingui/react/macro";
import type { Album } from "@littleloop/shared";
import {
  breakpoints,
  colors,
  fontSize,
  fonts,
  radii,
  spacing,
  touchTarget,
} from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { type ReactNode, useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { api } from "../../api";
import { AlbumCard, allVideos } from "../../components/AlbumCard.tsx";
import { Button } from "../../components/Button.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Screen } from "../../components/Screen.tsx";
import { TabBar } from "../../components/TabBar.tsx";
import { Txt } from "../../components/Txt.tsx";

/** What may be watched, asked for again each time the picker is shown. */
const useAlbums = () => {
  const [albums, setAlbums] = useState<ReadonlyArray<Album> | "loading" | "failed">("loading");
  const { t } = useLingui();
  const everything = t`All Videos`;
  const load = useCallback(() => {
    api.childFeed().then(
      (feed) =>
        setAlbums(
          feed.allVideos.length === 0
            ? []
            : [
                {
                  key: allVideos,
                  artwork: allVideos,
                  labels: { "ar-EG": everything, en: everything },
                },
                ...feed.albums,
              ],
        ),
      () => setAlbums("failed"),
    );
  }, [everything]);
  useFocusEffect(load);
  return { albums, retry: load };
};

/** Nothing approved yet. Calm, and never filled with sample content. */
function Quiet({ title, detail }: { title: ReactNode; detail: ReactNode }) {
  return (
    <View style={styles.quiet}>
      <Image
        source={require("../../../assets/images/sleeping-elephant.png")}
        style={styles.sleeper}
        contentFit="contain"
        alt=""
      />
      <Txt audience="child" weight="heading" size="screenHeading" role="heading">
        {title}
      </Txt>
      <Txt audience="child" size="childLabel" style={styles.centred}>
        {detail}
      </Txt>
    </View>
  );
}

const pairs = (albums: ReadonlyArray<Album>) =>
  Array.from({ length: Math.ceil(albums.length / 2) }, (_, row) =>
    albums.slice(row * 2, row * 2 + 2),
  );

/** Screen 05, and screen 18's two-column grid on tablets. */
export default function AlbumPicker() {
  const { albums, retry } = useAlbums();
  const { t } = useLingui();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const grid = width >= breakpoints.tablet;

  return (
    <Screen maxWidth={grid ? 960 : 480}>
      <View style={styles.header}>
        <View style={styles.brand}>
          <Image source={require("../../../assets/images/logo.png")} style={styles.logo} alt="" />
          <Text style={styles.wordmark}>LittleLoop</Text>
        </View>
        <Pressable
          role="button"
          aria-label={t`Adult gate`}
          style={styles.gate}
          onPress={() => router.push("/unlock")}
        >
          <Icon name="lockKeyhole" />
          <Txt size="supporting" weight="label">
            <Trans>Adult gate</Trans>
          </Txt>
        </Pressable>
      </View>

      {albums === "loading" ? (
        <View style={styles.quiet}>
          <ActivityIndicator size="large" color={colors.brandPlum} aria-label={t`Loading`} />
        </View>
      ) : albums === "failed" ? (
        <View style={styles.page}>
          <Quiet
            title={<Trans>Can't open the videos</Trans>}
            detail={<Trans>Ask a grown-up to check the internet.</Trans>}
          />
          <Button label={<Trans>Try again</Trans>} onPress={retry} />
        </View>
      ) : albums.length === 0 ? (
        <Quiet
          title={<Trans>No videos yet</Trans>}
          detail={<Trans>Ask a grown-up to add some.</Trans>}
        />
      ) : grid ? (
        <ScrollView contentContainerStyle={styles.gridPage}>
          <Txt audience="child" weight="heading" size="screenHeading" role="heading">
            <Trans>What shall we watch?</Trans>
          </Txt>
          <View style={styles.grid}>
            {pairs(albums).map((row) => (
              <View key={row[0]?.key} style={styles.gridRow}>
                {row.map((album) => (
                  <AlbumCard key={album.key} album={album} tile />
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          {albums.map((album) => (
            <AlbumCard key={album.key} album={album} />
          ))}
        </ScrollView>
      )}

      <TabBar />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.l,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: spacing.s },
  logo: { width: 44, height: 44, borderRadius: radii.control },
  wordmark: {
    fontFamily: fonts.wordmark,
    fontSize: fontSize.screenHeading,
    color: colors.textInk,
  },
  gate: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    borderRadius: radii.control,
    backgroundColor: "#FFE58A80",
  },
  page: { flex: 1, padding: spacing.xl },
  quiet: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.m,
    padding: spacing.xl,
  },
  sleeper: { width: 230, height: 205 },
  centred: { textAlign: "center" },
  list: { paddingHorizontal: spacing.l, paddingBottom: spacing.l, gap: spacing.l },
  gridPage: { flexGrow: 1, padding: spacing.xl, gap: spacing.l },
  grid: { flex: 1, gap: spacing.l },
  gridRow: { flex: 1, flexDirection: "row", gap: spacing.l },
});

import { Trans, useLingui } from "@lingui/react/macro";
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
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { AlbumCard } from "../../components/AlbumCard.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Screen } from "../../components/Screen.tsx";
import { TabBar } from "../../components/TabBar.tsx";
import { Txt } from "../../components/Txt.tsx";
import { albums } from "../../fixtures/albums.ts";

/** Screen 05, and screen 18's two-column grid on tablets. */
export default function AlbumPicker() {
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
          onPress={() => router.push("/parent")}
        >
          <Icon name="lockKeyhole" />
          <Txt size="supporting" weight="label">
            <Trans>Adult gate</Trans>
          </Txt>
        </Pressable>
      </View>

      {grid ? (
        <View style={styles.gridPage}>
          <Txt audience="child" weight="heading" size="screenHeading" role="heading">
            <Trans>What shall we watch?</Trans>
          </Txt>
          <View style={styles.grid}>
            {[albums.slice(0, 2), albums.slice(2)].map((row) => (
              <View key={row[0]?.key} style={styles.gridRow}>
                {row.map((album) => (
                  <AlbumCard key={album.key} album={album} tile />
                ))}
              </View>
            ))}
          </View>
        </View>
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
  list: { paddingHorizontal: spacing.l, paddingBottom: spacing.l, gap: spacing.l },
  gridPage: { flex: 1, padding: spacing.xl, gap: spacing.l },
  grid: { flex: 1, gap: spacing.l },
  gridRow: { flex: 1, flexDirection: "row", gap: spacing.l },
});

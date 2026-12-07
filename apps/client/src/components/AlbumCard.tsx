import type { Album, AlbumArtwork } from "@littleloop/shared";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

const looks: Record<AlbumArtwork, { image: number; surface: string; ink: string }> = {
  "all-videos": {
    image: require("../../assets/images/awake-elephant.png"),
    surface: colors.brandPlum,
    ink: colors.onPlum,
  },
  animals: {
    image: require("../../assets/images/animals-collection.png"),
    surface: colors.brandMint,
    ink: colors.onMintAndButter,
  },
  numbers: {
    image: require("../../assets/images/numbers-collection.png"),
    surface: colors.brandButter,
    ink: colors.onMintAndButter,
  },
  songs: {
    image: require("../../assets/images/songs-collection.png"),
    surface: colors.surfaceLavender,
    ink: colors.textInk,
  },
};

/** One large illustrated target per album. `tile` is the tablet grid shape. */
export function AlbumCard({ album, tile = false }: { album: Album; tile?: boolean }) {
  const { locale, isRtl } = useLocale();
  const look = looks[album.artwork];
  const label = album.labels[locale] ?? album.labels.en ?? album.key;

  return (
    <Pressable
      role="button"
      aria-label={label}
      style={({ pressed }) => [
        styles.card,
        tile ? styles.tile : styles.row,
        { backgroundColor: look.surface, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Image
        source={look.image}
        contentFit="contain"
        style={tile ? styles.tileArt : styles.rowArt}
        alt=""
      />
      <View style={[styles.caption, tile && styles.tileCaption]}>
        <Txt
          audience="child"
          weight="heading"
          size="screenHeading"
          color={look.ink}
          style={styles.label}
        >
          {label}
        </Txt>
        <Icon name={isRtl ? "chevronLeft" : "chevronRight"} size={28} color={look.ink} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.illustratedTile, overflow: "hidden", minHeight: touchTarget.child },
  row: { flexDirection: "row", alignItems: "center", height: 124, paddingHorizontal: spacing.m },
  tile: { flex: 1, padding: spacing.l },
  rowArt: { width: 140, height: 116 },
  tileArt: { flex: 1, width: "100%" },
  caption: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingStart: spacing.m,
    gap: spacing.s,
  },
  // In a tile the artwork takes the spare height, not the caption.
  tileCaption: { flexGrow: 0, paddingStart: 0 },
  label: { flexShrink: 1 },
});

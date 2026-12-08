import type { Album } from "@littleloop/shared";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { albumArt, art } from "../media/artwork.ts";
import { albumLabel } from "../media/format.ts";
import { Squishy } from "../motion/Squishy.tsx";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

/** Not an album of the household's: it is every published video. */
export const allVideos = "all-videos";

const mint = { surface: colors.brandMint, ink: colors.onMintAndButter };
const butter = { surface: colors.brandButter, ink: colors.onMintAndButter };
const lavender = { surface: colors.surfaceLavender, ink: colors.textInk };
const soft = [mint, butter, lavender] as const;

/** A card colour each picture stands out on: a butter moon needs no butter card. */
const colours: Record<string, (typeof soft)[number]> = {
  animals: mint,
  numbers: butter,
  songs: lavender,
  "shapes-colors": lavender,
  vehicles: lavender,
  "nature-plants": butter,
  family: lavender,
  bedtime: lavender,
  food: mint,
  weather: mint,
  ocean: butter,
  "music-instruments": mint,
  "letters-reading": mint,
  "sports-play": mint,
  space: butter,
};

/** Artwork added later still gets a steady colour. */
const colourOf = (artwork: string) =>
  colours[artwork] ??
  soft[[...artwork].reduce((sum, c) => sum + c.charCodeAt(0), 0) % soft.length] ??
  mint;

/** One large illustrated target per album. `tile` is the tablet grid shape. */
export function AlbumCard({
  album,
  onPress,
  tile = false,
}: {
  album: Album;
  onPress: () => void;
  tile?: boolean;
}) {
  const { locale, isRtl } = useLocale();
  const everything = album.artwork === allVideos;
  const look = everything
    ? { surface: colors.brandPlum, ink: colors.onPlum }
    : colourOf(album.artwork);
  const label = albumLabel(album, locale);

  return (
    <Squishy
      role="button"
      aria-label={label}
      onPress={onPress}
      outer={tile && styles.fill}
      style={[styles.card, tile ? styles.tile : styles.row, { backgroundColor: look.surface }]}
    >
      <Image
        source={everything ? art("awake-elephant") : albumArt(album.artwork)}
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
    </Squishy>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.illustratedTile, overflow: "hidden", minHeight: touchTarget.child },
  row: { flexDirection: "row", alignItems: "center", height: 124, paddingHorizontal: spacing.m },
  tile: { flex: 1, padding: spacing.l },
  fill: { flex: 1 },
  rowArt: { width: 140, height: 116 },
  tileArt: { flex: 1, width: "100%", minHeight: 0 },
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

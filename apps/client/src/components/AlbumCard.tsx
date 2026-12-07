import type { Album } from "@littleloop/shared";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { albumArt, art } from "../media/artwork.ts";
import { albumLabel } from "../media/format.ts";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

/** Not an album of the household's: it is every published video. */
export const allVideos = "all-videos";

const soft = [
  { surface: colors.brandMint, ink: colors.onMintAndButter },
  { surface: colors.brandButter, ink: colors.onMintAndButter },
  { surface: colors.surfaceLavender, ink: colors.textInk },
] as const;

/** The first collections keep their own colours; others get a steady one. */
const colourOf = (artwork: string) => {
  const known = ["animals", "numbers", "songs"].indexOf(artwork);
  const index = known >= 0 ? known : [...artwork].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return soft[index % soft.length] ?? soft[0];
};

/** One large illustrated target per album. `tile` is the tablet grid shape. */
export function AlbumCard({ album, tile = false }: { album: Album; tile?: boolean }) {
  const { locale, isRtl } = useLocale();
  const everything = album.artwork === allVideos;
  const look = everything
    ? { surface: colors.brandPlum, ink: colors.onPlum }
    : colourOf(album.artwork);
  const label = albumLabel(album, locale);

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
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.illustratedTile, overflow: "hidden", minHeight: touchTarget.child },
  row: { flexDirection: "row", alignItems: "center", height: 124, paddingHorizontal: spacing.m },
  tile: { flex: 1, minHeight: 220, padding: spacing.l },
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

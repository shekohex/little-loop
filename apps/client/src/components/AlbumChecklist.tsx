/** Screen 28's album rows. A video can be in any number of them. */
import type { AlbumSummary } from "@littleloop/shared";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { albumArt } from "../media/artwork.ts";
import { albumLabel } from "../media/format.ts";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

export function AlbumChecklist({
  albums,
  chosen,
  onChange,
}: {
  albums: ReadonlyArray<AlbumSummary>;
  chosen: ReadonlyArray<string>;
  onChange: (keys: string[]) => void;
}) {
  const { locale } = useLocale();
  return (
    <View style={styles.list}>
      {albums.map((album) => {
        const checked = chosen.includes(album.key);
        const label = albumLabel(album, locale);
        return (
          <Pressable
            key={album.key}
            role="checkbox"
            aria-checked={checked}
            aria-label={label}
            onPress={() =>
              onChange(checked ? chosen.filter((key) => key !== album.key) : [...chosen, album.key])
            }
            style={[styles.row, checked && styles.checked]}
          >
            <View style={[styles.box, checked && styles.ticked]}>
              {checked && <Icon name="check" size={16} color={colors.onPlum} />}
            </View>
            <Image
              source={albumArt(album.artwork)}
              style={styles.art}
              contentFit="contain"
              alt=""
            />
            <Txt weight="label" style={styles.label}>
              {label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.s },
  row: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    paddingHorizontal: spacing.m,
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
  },
  checked: { backgroundColor: colors.brandMint },
  box: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.brandPlum,
    alignItems: "center",
    justifyContent: "center",
  },
  ticked: { backgroundColor: colors.brandPlum },
  art: { width: 56, height: 44 },
  label: { flex: 1 },
});

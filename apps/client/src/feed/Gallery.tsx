/**
 * Every video of the open album as a big picture, in the album's own order. A
 * child needs no words for it: tap a picture to watch from there, or the cross
 * to go back. The one that was on screen is framed and marked.
 */
import { useLingui } from "@lingui/react/macro";
import type { ChildVideo } from "@littleloop/shared";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { BackHandler, FlatList, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBackend } from "../backend/BackendProvider.tsx";
import { Icon } from "../components/Icon.tsx";
import { RoundButton } from "../components/RoundButton.tsx";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { videoTitle } from "../media/format.ts";
import { Sprite } from "../sprites/Sprite.tsx";

/** The frames take turns, so neighbours never look like one picture. */
const frames = [colors.brandMint, colors.brandButter, colors.surfaceLavender] as const;
/** A picture is never wider than this, so a tablet shows more rather than bigger. */
const widest = 220;
const gap = spacing.m;

export function Gallery({
  videos,
  index,
  onPick,
  onClose,
}: {
  videos: ReadonlyArray<ChildVideo>;
  /** The video it was opened from; past the last one is the end page. */
  index: number;
  onPick: (index: number) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const { media } = useBackend();
  const { locale } = useLocale();
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (Platform.OS === "web") {
      const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);

  const inside = width - spacing.l * 2;
  const columns = Math.max(2, Math.ceil((inside + gap) / (widest + gap)));
  const size = Math.floor((inside - gap * (columns - 1)) / columns);
  const row = Math.floor(Math.min(index, videos.length - 1) / columns);

  return (
    <View style={styles.page} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View style={[styles.banner, { paddingTop: insets.top + spacing.m }]}>
        <RoundButton icon="close" label={t`Back to the video`} size={64} onPress={onClose} />
        <Sprite slot="mascot.wave" size={72} />
      </View>
      {width > 0 && (
        <FlatList
          // Turned sideways it has another number of columns, which a list cannot change.
          key={columns}
          data={videos}
          numColumns={columns}
          keyExtractor={(video) => video.id}
          initialScrollIndex={Math.max(0, row - 1)}
          getItemLayout={(_, line) => ({
            length: size + gap,
            offset: spacing.l + (size + gap) * line,
            index: line,
          })}
          columnWrapperStyle={styles.row}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + spacing.xl }]}
          renderItem={({ item, index: at }) => (
            <Pressable
              role="button"
              aria-label={videoTitle(item, locale)}
              aria-selected={at === index}
              onPress={() => onPick(at)}
              style={({ pressed }) => [
                styles.tile,
                { width: size, height: size, backgroundColor: frames[at % frames.length] },
                at === index && styles.here,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.picture}>
                <Image
                  source={media.source(item.thumbnailUrl)}
                  style={styles.fill}
                  contentFit="cover"
                  cachePolicy="memory"
                  recyclingKey={item.id}
                  alt=""
                />
              </View>
              {at === index && (
                <View style={styles.badge}>
                  <Icon name="play" size={24} color={colors.textInk} />
                </View>
              )}
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.surfaceCream,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.l,
    paddingBottom: spacing.m,
    backgroundColor: colors.brandPlum,
    borderBottomLeftRadius: radii.illustratedTile,
    borderBottomRightRadius: radii.illustratedTile,
  },
  list: { padding: spacing.l, gap },
  row: { gap },
  tile: {
    padding: spacing.s,
    borderRadius: radii.illustratedTile,
    boxShadow: "0 2px 8px rgba(34, 24, 39, 0.18)",
  },
  here: { borderWidth: 6, borderColor: colors.brandPlum, padding: 2 },
  pressed: { transform: [{ scale: 0.96 }] },
  picture: {
    flex: 1,
    overflow: "hidden",
    borderRadius: radii.card - 2,
    backgroundColor: colors.surfaceSand,
  },
  fill: { width: "100%", height: "100%" },
  badge: {
    position: "absolute",
    bottom: spacing.m,
    end: spacing.m,
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandButter,
    borderWidth: 3,
    borderColor: colors.brandPlum,
  },
});

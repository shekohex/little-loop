/**
 * Screen 05, and screen 18's grid on tablets and phones on their side. There is
 * no tab bar: the mockup's Home and Albums are this one screen, Kids has nothing
 * a child can use with one profile, and the only way out is the grown-ups' gate.
 */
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
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useChildFeed } from "../../child/useChildFeed.ts";
import { useChildren } from "../../children/ChildrenProvider.tsx";
import { AlbumCard, allVideos } from "../../components/AlbumCard.tsx";
import { Avatar } from "../../components/Avatar.tsx";
import { Button } from "../../components/Button.tsx";
import { ChildNotice } from "../../components/ChildNotice.tsx";
import { Icon } from "../../components/Icon.tsx";
import { RoundButton } from "../../components/RoundButton.tsx";
import { Screen } from "../../components/Screen.tsx";
import { Txt } from "../../components/Txt.tsx";
import { primeStage } from "../../feed/stage";
import { Arrival } from "../../motion/Arrival.tsx";
import { useMotion } from "../../motion/MotionProvider.tsx";
import { Sprite } from "../../sprites/Sprite.tsx";

const rowsOf = (albums: ReadonlyArray<Album>, columns: number) =>
  Array.from({ length: Math.ceil(albums.length / columns) }, (_, row) =>
    albums.slice(row * columns, (row + 1) * columns),
  );

function Gate({ onPlum = false }: { onPlum?: boolean }) {
  const { t } = useLingui();
  const router = useRouter();
  return (
    <Pressable
      role="button"
      aria-label={t`Adult gate`}
      style={[styles.gate, onPlum && styles.gateOnPlum]}
      onPress={() => router.push("/unlock")}
    >
      <Icon name="lockKeyhole" />
      <Txt size="supporting" weight="label" style={styles.gateLabel}>
        <Trans>Adult gate</Trans>
      </Txt>
    </Pressable>
  );
}

/** With several children: whose albums these are, and a way to hand the device to another. */
function WhoButton() {
  const { t } = useLingui();
  const { several, watching, watch } = useChildren();
  if (!several || !watching) return null;
  return (
    <Pressable
      role="button"
      aria-label={t`Change who is watching`}
      onPress={() => watch(null)}
      style={styles.who}
    >
      <Avatar name={watching.avatar} size={40} />
    </Pressable>
  );
}

export default function AlbumPicker() {
  const { feed, downloadedOnly, failed, online, refresh } = useChildFeed();
  const { t } = useLingui();
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const grid = width >= breakpoints.tablet;
  const everything = t`All Videos`;

  const albums: ReadonlyArray<Album> = feed?.allVideos.length
    ? [
        { key: allVideos, artwork: allVideos, labels: { "ar-EG": everything, en: everything } },
        ...feed.albums,
      ]
    : [];

  const { mascot, celebrations, haptic } = useMotion();
  const [opening, setOpening] = useState(false);
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(later.current), []);
  // Cleared on the way back, not on the way out: the list must not flash up
  // again while the video's screen is still arriving.
  useFocusEffect(useCallback(() => setOpening(false), []));

  const open = (key: string) => {
    if (opening) return;
    // From the tap itself, so the first video may start with sound.
    primeStage();
    haptic("tap");
    const go = () => router.push({ pathname: "/watch/[key]", params: { key } });
    if (!mascot && !celebrations) return go();
    setOpening(true);
    later.current = setTimeout(go, 800);
  };
  const card = (album: Album, order: number) => (
    <Arrival key={album.key} order={order} style={grid && styles.cell}>
      <AlbumCard album={album} tile={grid} onPress={() => open(album.key)} />
    </Arrival>
  );
  // A phone on its side fits three across; a big screen only once there are many.
  const short = height < 500;
  const columns = short || (width >= 1000 && albums.length > 4) ? 3 : 2;
  const rows = rowsOf(albums, columns);
  // Rows share the height of the screen, but never get too small to hit.
  const shown = short ? 1 : Math.max(1, Math.min(rows.length, 2));
  const rowHeight = Math.min(360, Math.max(180, (height - 140) / shown - spacing.l * 1.5));

  // With no connection only downloaded videos can play; without any, say so.
  const state =
    !online && !downloadedOnly ? "offline" : !feed ? (failed ? "failed" : "loading") : null;

  return (
    <Screen maxWidth={grid ? 1280 : 480}>
      <View style={[styles.header, grid && styles.banner]}>
        <View style={styles.brand}>
          <Image source={require("../../../assets/images/logo.png")} style={styles.logo} alt="" />
          {!grid && <Text style={styles.wordmark}>LittleLoop</Text>}
        </View>
        {grid && (
          <Txt
            audience="child"
            weight="heading"
            size="screenHeading"
            color={colors.onPlum}
            role="heading"
            style={styles.question}
          >
            <Trans>What shall we watch?</Trans>
          </Txt>
        )}
        <View style={styles.right}>
          <WhoButton />
          <Gate onPlum={grid} />
        </View>
      </View>

      {downloadedOnly && (
        // Screen 07: what can still be watched, and no wall in the way.
        <View style={styles.offline} role="status">
          <Sprite slot="offline" size={64} />
          <Txt audience="child" size="childLabel" weight="label" style={styles.offlineText}>
            <Trans>No connection. These videos are on this device.</Trans>
          </Txt>
          <RoundButton icon="replay" label={t`Try again`} size={56} onPress={refresh} />
        </View>
      )}

      {state === "loading" ? (
        <View style={styles.waiting}>
          <Sprite slot="loading" size={160} label={t`Loading`} />
        </View>
      ) : state ? (
        <ChildNotice
          picture={state === "offline" ? "offline" : "generic-error"}
          title={
            state === "offline" ? (
              <Trans>No connection</Trans>
            ) : (
              <Trans>Can't open the videos</Trans>
            )
          }
          detail={<Trans>Ask a grown-up to check the internet.</Trans>}
        >
          <Button
            label={<Trans>Try again</Trans>}
            icon={(color) => <Icon name="replay" color={color} />}
            onPress={refresh}
          />
        </ChildNotice>
      ) : albums.length === 0 ? (
        // Never filled with sample content.
        <ChildNotice
          picture="empty-child-mode"
          title={<Trans>No videos yet</Trans>}
          detail={<Trans>Ask a grown-up to add some.</Trans>}
        />
      ) : grid ? (
        <ScrollView contentContainerStyle={styles.grid}>
          {rows.map((row, line) => (
            <View key={row[0]?.key} style={[styles.gridRow, { height: rowHeight }]}>
              {row.map((album, place) => card(album, line * columns + place))}
              {Array.from({ length: columns - row.length }, (_, spare) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: empty cells have only a position
                <View key={spare} style={styles.spare} />
              ))}
            </View>
          ))}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.list}>{albums.map(card)}</ScrollView>
      )}

      {opening && (
        <View style={styles.opening} pointerEvents="none">
          {celebrations && (
            <Sprite
              slot="confetti.burst"
              size={Math.min(width, height, 480)}
              style={styles.burst}
            />
          )}
          <Sprite slot="album.open" size={200} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  who: {
    minWidth: touchTarget.minimum,
    minHeight: touchTarget.minimum,
    alignItems: "center",
    justifyContent: "center",
  },
  right: { flexDirection: "row", alignItems: "center", gap: spacing.s },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.m,
    padding: spacing.l,
  },
  banner: {
    backgroundColor: colors.brandPlum,
    borderBottomLeftRadius: radii.illustratedTile,
    borderBottomRightRadius: radii.illustratedTile,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: spacing.s },
  logo: { width: 56, height: 56, borderRadius: radii.control },
  wordmark: {
    fontFamily: fonts.wordmark,
    fontSize: fontSize.screenHeading,
    color: colors.textInk,
  },
  question: { flex: 1, textAlign: "center" },
  gate: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    borderRadius: radii.control,
    backgroundColor: "#FFE58A80",
    minWidth: 168,
  },
  // Room to spare: drawn again after the PIN screen, Android can wrap a label
  // that only just fits, and its second word is lost.
  gateLabel: { flexGrow: 1, textAlign: "center" },
  gateOnPlum: { backgroundColor: colors.brandButter },
  offline: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    marginHorizontal: spacing.l,
    marginBottom: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: "#A5F3D366",
  },
  offlineText: { flex: 1 },
  waiting: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: spacing.l, paddingBottom: spacing.l, gap: spacing.l },
  grid: { padding: spacing.xl, gap: spacing.l },
  gridRow: { flexDirection: "row", gap: spacing.l },
  spare: { flex: 1 },
  cell: { flex: 1 },
  opening: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF9F0B3",
  },
  burst: { position: "absolute" },
});

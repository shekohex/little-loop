/**
 * Screen 06: one video per page. A finished video moves on to the next, or
 * plays again if a parent chose that; the list ends where it ends, and there is
 * nothing here but watching, picking from the same videos, and going back.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import type { ChildVideo } from "@littleloop/shared";
import { colors, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBackend } from "../backend/BackendProvider.tsx";
import { useForeground, useOnline } from "../child/device.ts";
import { useChildren } from "../children/ChildrenProvider.tsx";
import { Button } from "../components/Button.tsx";
import { ChildNotice } from "../components/ChildNotice.tsx";
import { Icon } from "../components/Icon.tsx";
import { RoundButton } from "../components/RoundButton.tsx";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { videoTitle } from "../media/format.ts";
import { useMotion } from "../motion/MotionProvider.tsx";
import { setImmersive } from "../pinning/native";
import { Sprite } from "../sprites/Sprite.tsx";
import { useCountViewing } from "../viewing/ViewingTime.tsx";
import { readVideoEnd, type VideoEnd } from "../viewing/videoEnd.ts";
import { Gallery } from "./Gallery.tsx";
import { Pager, type PagerHandle } from "./Pager.tsx";
import { useStage } from "./stage";
import type { Stage } from "./types.ts";

/** This long on screen counts as watched, and the video is kept for next time. */
const watchedMs = 3000;

/** True once `value` has held for a moment, so quick loads show no spinner. */
const useLingering = (value: boolean, milliseconds = 500) => {
  const [lingering, setLingering] = useState(false);
  useEffect(() => {
    if (!value) {
      setLingering(false);
      return;
    }
    const timer = setTimeout(() => setLingering(true), milliseconds);
    return () => clearTimeout(timer);
  }, [value, milliseconds]);
  return value && lingering;
};

/** What the parent chose for the end of a video, read again each time the feed is shown. */
function useVideoEnd() {
  const { watching, scopeOf } = useChildren();
  const scope = scopeOf(watching);
  const [videoEnd, setVideoEnd] = useState<VideoEnd>("next");
  useFocusEffect(
    useCallback(() => {
      void readVideoEnd(scope).then(setVideoEnd);
    }, [scope]),
  );
  return videoEnd;
}

/** What lies over the current clip: nothing while it simply plays. */
function ClipState({
  stage,
  online,
  away,
}: {
  stage: Stage;
  online: boolean;
  /** Dragged mostly out of sight, which pauses it: not something to offer a button for. */
  away: boolean;
}) {
  const { t } = useLingui();
  const stuck = useLingering(!stage.showing && stage.status !== "failed");
  const buffering = useLingering(stage.status === "loading");

  if (!online && (stage.status === "failed" || stuck)) {
    return (
      <ChildNotice
        picture="offline"
        title={<Trans>No connection</Trans>}
        detail={<Trans>This video needs the internet.</Trans>}
      />
    );
  }
  if (stage.status === "failed") {
    return (
      <ChildNotice picture="video-unavailable" title={<Trans>This video can't play now</Trans>}>
        <Button
          look="outline"
          label={<Trans>Try again</Trans>}
          icon={(color) => <Icon name="replay" color={color} />}
          onPress={stage.retry}
        />
      </ChildNotice>
    );
  }
  return (
    <View style={styles.middle}>
      {stage.status === "ended" ? (
        <>
          <Sprite slot="mascot.wave" size={180} />
          <RoundButton icon="replay" label={t`Watch again`} size={104} onPress={stage.replay} />
        </>
      ) : stage.status === "paused" && !away ? (
        <RoundButton icon="play" label={t`Play`} size={104} onPress={stage.toggle} />
      ) : (
        buffering && <Sprite slot="loading" size={120} label={t`Loading`} />
      )}
    </View>
  );
}

export function Feed({
  videos,
  onUnavailable,
}: {
  videos: ReadonlyArray<ChildVideo>;
  /** A clip would not play: it may be gone, or this device's access may be. */
  onUnavailable: () => void;
}) {
  const { t } = useLingui();
  const { media, downloads } = useBackend();
  const router = useRouter();
  const { locale, isRtl } = useLocale();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const foreground = useForeground();
  const online = useOnline();
  const { still, transitions, haptic } = useMotion();
  const pager = useRef<PagerHandle>(null);
  /** The last gesture turned the sound back on, so it should do nothing else. */
  const unmuted = useRef(false);

  // Followed by video, not by number: the list can change while it is open.
  const [at, setAt] = useState(() => ({ id: videos[0]?.id ?? null, index: 0 }));
  const found = videos.findIndex((video) => video.id === at.id);
  const index =
    at.id === null ? videos.length : found >= 0 ? found : Math.min(at.index, videos.length);
  const clip = videos[index] ?? null;
  const active = focused && foreground;
  const loop = useVideoEnd() === "again";
  /** The gallery of this album's videos is over the feed. */
  const [browsing, setBrowsing] = useState(false);
  const [away, setAway] = useState(false);

  const onEnded = useCallback(() => pager.current?.advance(), []);
  const stage = useStage({ videos, index, active, loop, onEnded });
  const { turn, hold } = stage;
  useCountViewing(active);
  // Full screen while watching: the system bars come back with a swipe.
  useEffect(() => {
    if (!active) return;
    setImmersive(true);
    return () => setImmersive(false);
  }, [active]);

  const { status, retry, toggle, setSilent, silent, gesture } = stage;
  // Only the connection coming back retries; a retry that fails stays failed.
  // Pictures that could not load while it was gone are drawn again too.
  const wasOnline = useRef(online);
  const [reconnects, setReconnects] = useState(0);
  useEffect(() => {
    if (online && !wasOnline.current) {
      setReconnects((count) => count + 1);
      // A clip left waiting by the outage may never resume by itself.
      if (status === "failed" || status === "loading") retry();
    }
    wasOnline.current = online;
  }, [online, status, retry]);

  const clipId = clip?.id;
  useEffect(() => {
    if (clipId && status === "failed" && online) onUnavailable();
  }, [clipId, status, online, onUnavailable]);

  const watched = useRef<ChildVideo | null>(null);
  const seen =
    clip !== null &&
    (status === "ended" ||
      (status === "playing" &&
        stage.progress * clip.durationMs >= Math.min(watchedMs, clip.durationMs * 0.8)));
  useEffect(() => {
    if (seen) watched.current = clip;
  }, [seen, clip]);
  // Fetched once the child has moved on or stopped, so as not to slow what is playing.
  const keep = useCallback(() => {
    if (watched.current) downloads.keepWatched(watched.current);
    watched.current = null;
  }, [downloads]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each video's turn ends with `keep`
  useEffect(() => keep, [clipId, keep]);
  useEffect(() => {
    if (!active || status === "ended") keep();
  }, [active, status, keep]);

  const leave = useCallback(() => router.dismissTo("/albums"), [router]);

  const browse = () => {
    hold(true);
    haptic("tap");
    setBrowsing(true);
  };
  const close = useCallback(() => {
    hold(false);
    setBrowsing(false);
  }, [hold]);
  const pick = (page: number) => {
    haptic("tap");
    // From the tap itself, so it may start with sound.
    turn(page);
    setAt({ id: videos[page]?.id ?? null, index: page });
    setBrowsing(false);
  };

  useEffect(() => {
    if (Platform.OS !== "web" || !focused || browsing) return;
    const onKey = (event: KeyboardEvent) => {
      // A focused button handles its own Space.
      const onButton = (event.target as HTMLElement | null)?.getAttribute("role") === "button";
      if (event.key === "Escape") leave();
      else if (event.key === " " && !onButton) {
        event.preventDefault();
        toggle();
      } else if (event.key === "m" || event.key === "M") setSilent(!silent);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focused, browsing, leave, toggle, setSilent, silent]);

  // The controls are light over a video, dark over a cream notice.
  const noticed = status === "failed" || (!online && !stage.showing);

  const renderPage = (page: number) => {
    const video = videos[page];
    if (!video) {
      return (
        <ChildNotice picture="feed-end" title={<Trans>That's all the videos</Trans>}>
          <Button
            label={<Trans>Choose another album</Trans>}
            icon={(color) => <Icon name="folders" color={color} />}
            onPress={leave}
          />
        </ChildNotice>
      );
    }
    return (
      <Image
        key={`${video.id}.${reconnects}`}
        source={media.source(video.thumbnailUrl)}
        style={styles.poster}
        contentFit="contain"
        cachePolicy="memory"
        transition={280}
        // Not `alt`: expo-image drops that on web.
        accessibilityLabel={videoTitle(video, locale)}
      />
    );
  };

  return (
    <View style={styles.screen}>
      {/* Dark icons would vanish into the video, and into the gallery's banner. */}
      <StatusBar style={!browsing && (noticed || !clip) ? "dark" : "light"} />
      <View
        style={styles.feed}
        aria-hidden={browsing}
        importantForAccessibility={browsing ? "no-hide-descendants" : "auto"}
      >
        <Pager
          ref={pager}
          count={videos.length + 1}
          index={index}
          onIndex={(page) => {
            turn(page);
            setAt({ id: videos[page]?.id ?? null, index: page });
          }}
          onDrag={(gone) => {
            hold(gone);
            setAway(gone);
          }}
          onTap={() => {
            if (clip && status !== "failed" && !unmuted.current) toggle();
          }}
          onGesture={() => {
            unmuted.current = gesture();
          }}
          active={focused && !browsing}
          slide={still ? "none" : transitions ? "spring" : "ease"}
          renderPage={renderPage}
          layers={stage.surfaces}
          overlay={clip && <ClipState stage={stage} online={online} away={away} />}
        />

        <View style={[styles.top, { paddingTop: insets.top + spacing.m }]}>
          <RoundButton
            icon={isRtl ? "chevronRight" : "chevronLeft"}
            label={t`Back to albums`}
            onPress={leave}
          />
          {videos.length > 1 && (
            <RoundButton icon="grid" label={t`All the videos`} size={72} onPress={browse} />
          )}
          {clip ? (
            <RoundButton
              icon={silent ? "soundOff" : "soundOn"}
              label={silent ? t`Turn sound on` : t`Turn sound off`}
              onPress={() => setSilent(!silent)}
            />
          ) : (
            // Keeps the gallery's button in the middle.
            <View style={styles.spare} />
          )}
        </View>

        {/* For keyboards and screen readers; a swipe down does the same. */}
        {index > 0 && (
          <Pressable
            role="button"
            aria-label={t`Previous video`}
            onPress={() => pager.current?.step(-1)}
            style={styles.hidden}
          />
        )}

        {clip && (
          <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.s }]}>
            <Pressable
              role="button"
              aria-label={t`Next video`}
              onPress={() => {
                gesture();
                pager.current?.step(1);
              }}
              style={[styles.next, !noticed && styles.shadowed]}
            >
              <Icon
                name="chevronsUp"
                size={44}
                color={noticed ? colors.brandPlum : colors.surfaceCream}
              />
            </Pressable>
            {/* A media timeline runs left to right in every language. */}
            <View style={styles.track}>
              <View
                style={[styles.played, { width: `${Math.round(stage.progress * 1000) / 10}%` }]}
              />
            </View>
          </View>
        )}
      </View>
      {browsing && <Gallery videos={videos} index={index} onPick={pick} onClose={close} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.brandPlum },
  feed: { flex: 1 },
  poster: { width: "100%", height: "100%", pointerEvents: "none" },
  spare: { width: 60 },
  middle: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "box-none",
  },
  top: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: spacing.l,
    pointerEvents: "box-none",
  },
  hidden: { position: "absolute", width: 1, height: 1, opacity: 0 },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    gap: spacing.s,
    pointerEvents: "box-none",
  },
  next: {
    width: 72,
    height: 60,
    alignItems: "center",
    justifyContent: "center",
  },
  shadowed: { filter: "drop-shadow(0 1px 4px rgba(34, 24, 39, 0.7))" },
  track: {
    alignSelf: "stretch",
    height: 6,
    marginHorizontal: spacing.l,
    borderRadius: 3,
    // Native swaps `left` for `right` in Arabic; web leaves it alone.
    ...((Platform.OS === "web" ? {} : { direction: "ltr" }) as object),
  },
  played: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 3,
    backgroundColor: colors.brandButter,
  },
});

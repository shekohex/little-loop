/**
 * A preview of one video: the parent's, or the server administrator's review,
 * which reads the same files from addresses of its own.
 */
import { useLingui } from "@lingui/react/macro";
import type { Video } from "@littleloop/shared";
import { colors, radii } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useBackend } from "../backend/BackendProvider.tsx";
import { cappedBuffer } from "../media/buffer.ts";
import { Icon } from "./Icon.tsx";

export function Player({
  video,
  media: given,
}: {
  video: Video;
  media?: { video: string; thumbnail: string };
}) {
  const { t } = useLingui();
  const backend = useBackend().media;
  const media = given ?? {
    video: backend.videoPath(video.id),
    thumbnail: backend.thumbnailPath(video),
  };
  const [started, setStarted] = useState(false);
  // The player exists before the tap: browsers only start sound from the tap
  // itself, on a video element that is already there.
  const player = useVideoPlayer(backend.source(media.video), (created) => {
    if (cappedBuffer) created.bufferOptions = cappedBuffer;
  });
  const portrait = (video.height ?? 0) > (video.width ?? 0);
  return (
    <View style={[styles.frame, portrait ? styles.portrait : styles.landscape]}>
      <VideoView
        player={player}
        style={styles.fill}
        contentFit="contain"
        nativeControls={started}
        playsInline
      />
      {!started && (
        <Pressable
          role="button"
          aria-label={t`Play preview`}
          onPress={() => {
            player.play();
            setStarted(true);
          }}
          style={styles.cover}
        >
          <Image
            source={backend.source(media.thumbnail)}
            style={styles.fill}
            contentFit="contain"
            cachePolicy="memory"
            alt=""
          />
          <View style={styles.play}>
            <Icon name="play" size={28} color={colors.onPlum} />
          </View>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: "hidden",
    borderRadius: radii.card,
    backgroundColor: colors.textInk,
    alignSelf: "center",
  },
  portrait: { height: 360, aspectRatio: 9 / 16 },
  landscape: { width: "100%", aspectRatio: 16 / 9 },
  fill: { width: "100%", height: "100%" },
  cover: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.textInk,
  },
  play: {
    position: "absolute",
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#47203FE6",
  },
});

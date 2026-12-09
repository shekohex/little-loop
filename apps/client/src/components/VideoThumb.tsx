import type { Video } from "@littleloop/shared";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { useBackend } from "../backend/BackendProvider.tsx";
import { duration } from "../media/format.ts";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

export const hasMedia = (video: Pick<Video, "status">) =>
  video.status === "draft" || video.status === "published" || video.status === "hidden";

/** A video's chosen picture and length. Videos without one yet show an icon. */
export function VideoThumb({ video, style }: { video: Video; style?: StyleProp<ViewStyle> }) {
  const { media } = useBackend();
  return (
    <View style={[styles.box, style]}>
      {hasMedia(video) ? (
        <Image
          source={media.source(media.thumbnailPath(video))}
          style={styles.fill}
          contentFit="cover"
          cachePolicy="memory"
          alt=""
        />
      ) : (
        <Icon name={video.status === "failed" ? "alert" : "film"} size={28} />
      )}
      {video.durationMs !== null && (
        <View style={styles.length}>
          <Txt size="supporting" weight="label" color={colors.onPlum}>
            {duration(video.durationMs)}
          </Txt>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: 96,
    height: 72,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
  },
  fill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  length: {
    position: "absolute",
    bottom: spacing.xs,
    end: spacing.xs,
    paddingHorizontal: spacing.xs,
    borderRadius: 6,
    backgroundColor: "#221827CC",
  },
});

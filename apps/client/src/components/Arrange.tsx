/**
 * Screen 27's list. A row moves by dragging its handle, or with the up and down
 * buttons, which work with touch, a keyboard and a screen reader alike.
 */
import { useLingui } from "@lingui/react/macro";
import type { Video } from "@littleloop/shared";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, View } from "react-native";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { videoTitle } from "../media/format.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { StatusChip } from "./StatusChip.tsx";
import { Txt } from "./Txt.tsx";
import { VideoThumb } from "./VideoThumb.tsx";

const rowHeight = 112;

function Handle({
  label,
  onStart,
  onDrag,
  onEnd,
}: {
  label: string;
  onStart: () => void;
  onDrag: (rows: number) => void;
  onEnd: () => void;
}) {
  const latest = useRef({ onStart, onDrag, onEnd });
  latest.current = { onStart, onDrag, onEnd };
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => latest.current.onStart(),
      onPanResponderMove: (_, gesture) => latest.current.onDrag(Math.round(gesture.dy / rowHeight)),
      onPanResponderRelease: () => latest.current.onEnd(),
      onPanResponderTerminate: () => latest.current.onEnd(),
    }),
  );
  return (
    <View {...pan.panHandlers} aria-label={label} style={styles.handle}>
      <Icon name="grip" />
    </View>
  );
}

function Control({
  icon,
  label,
  disabled = false,
  onPress,
}: {
  icon: IconName;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      role="button"
      aria-label={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={[styles.control, disabled && styles.disabled]}
    >
      <Icon name={icon} size={20} />
    </Pressable>
  );
}

export function Arrange({
  videos,
  onChange,
  onRemove,
}: {
  videos: ReadonlyArray<Video>;
  onChange: (videos: Video[]) => void;
  onRemove: (video: Video) => void;
}) {
  const { t } = useLingui();
  const { locale } = useLocale();
  const [dragged, setDragged] = useState<string | null>(null);
  const start = useRef(0);

  const move = (id: string, to: number) => {
    const next = [...videos];
    const from = next.findIndex((video) => video.id === id);
    const target = Math.min(next.length - 1, Math.max(0, to));
    const [video] = next.splice(from, 1);
    if (!video || from === target) return;
    next.splice(target, 0, video);
    onChange(next);
  };

  return (
    <View style={styles.list}>
      {videos.map((video, index) => {
        const title = videoTitle(video, locale);
        return (
          <View key={video.id} style={[styles.row, dragged === video.id && styles.dragged]}>
            <Handle
              label={t`Drag ${title}`}
              onStart={() => {
                start.current = index;
                setDragged(video.id);
              }}
              onDrag={(rows) => move(video.id, start.current + rows)}
              onEnd={() => setDragged(null)}
            />
            <VideoThumb video={video} style={styles.thumb} />
            <View style={styles.about}>
              <Txt weight="heading" numberOfLines={2}>
                {title}
              </Txt>
              <StatusChip status={video.status} />
            </View>
            <View>
              <Control
                icon="chevronUp"
                label={t`Move ${title} up`}
                disabled={index === 0}
                onPress={() => move(video.id, index - 1)}
              />
              <Control
                icon="chevronDown"
                label={t`Move ${title} down`}
                disabled={index === videos.length - 1}
                onPress={() => move(video.id, index + 1)}
              />
            </View>
            <Control
              icon="minus"
              label={t`Remove ${title} from this album`}
              onPress={() => onRemove(video)}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.s },
  row: {
    height: rowHeight - spacing.s,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182714",
    backgroundColor: colors.surfaceCream,
  },
  dragged: { borderColor: colors.brandPlum, backgroundColor: colors.surfaceLavender },
  handle: {
    width: 32,
    height: touchTarget.minimum,
    alignItems: "center",
    justifyContent: "center",
    // Dragging the handle must not scroll the page.
    ...({ touchAction: "none", cursor: "grab", userSelect: "none" } as object),
  },
  thumb: { width: 64 },
  about: { flex: 1, gap: spacing.xs },
  control: {
    width: touchTarget.minimum - 4,
    height: touchTarget.minimum - 4,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
  },
  disabled: { opacity: 0.25 },
});

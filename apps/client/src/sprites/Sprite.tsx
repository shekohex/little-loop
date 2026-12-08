/**
 * One slot of the sprite pack: an atlas clipped to a single cell and stepped
 * through on the UI thread. With motion off it holds the pack's still frame.
 */
import type { SpriteSlot } from "@littleloop/shared/sprites";
import { Image } from "expo-image";
import { useCallback, useEffect, useRef, useState } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { useMotion } from "../motion/MotionProvider.tsx";
import { useSheet } from "./store.ts";

/** Answered by the "celebrations" switch; the rest by "mascot animations". */
const celebratory: ReadonlySet<SpriteSlot> = new Set([
  "celebrate.hop",
  "parent.done",
  "confetti.burst",
]);

/** The elephant is drawn looking along an English line, so Arabic turns it round. */
const directional: ReadonlySet<SpriteSlot> = new Set([
  "mascot.idle",
  "mascot.wave",
  "timesup.sleep",
  "pin.wrong",
  "pin.success",
  "empty.state",
  "offline",
  "error.generic",
]);

export interface SpriteProps {
  readonly slot: SpriteSlot;
  /** The longer side of the box, in points. */
  readonly size: number;
  /** When a `once` or `once-hold` animation has finished, or would have. */
  readonly onEnd?: () => void;
  /** Below 1 plays slower than the pack asks. */
  readonly speed?: number;
  /**
   * Loaded but not started, and not shown: for a reaction that must appear the
   * moment it is wanted.
   */
  readonly waiting?: boolean;
  /** Play regardless of the switches, for the dashboard's preview. */
  readonly preview?: boolean;
  /** Read aloud. Without one it is decoration. */
  readonly label?: string;
  readonly style?: StyleProp<ViewStyle>;
}

export function Sprite({
  slot,
  size,
  onEnd,
  speed = 1,
  preview = false,
  waiting = false,
  label,
  style,
}: SpriteProps) {
  const sheet = useSheet(slot);
  const motion = useMotion();
  const { isRtl } = useLocale();
  const play = preview || (celebratory.has(slot) ? motion.celebrations : motion.mascot);
  return (
    <SheetPlayer
      sheet={sheet}
      size={size}
      play={play}
      waiting={waiting}
      speed={speed}
      mirrored={isRtl && !preview && directional.has(slot)}
      {...(onEnd ? { onEnd } : {})}
      {...(label ? { label } : {})}
      style={style}
    />
  );
}

export function SheetPlayer({
  sheet,
  size,
  play,
  waiting = false,
  speed = 1,
  mirrored = false,
  onEnd,
  label,
  style,
}: {
  sheet: ReturnType<typeof useSheet>;
  size: number;
  play: boolean;
  waiting?: boolean;
  speed?: number;
  mirrored?: boolean;
  onEnd?: () => void;
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { cell, columns, frames, fps, playback, anchor, still } = sheet.animation;
  const scale = size / Math.max(cell.w, cell.h);
  const width = Math.round(cell.w * scale);
  const height = Math.round(cell.h * scale);
  const rows = Math.ceil(frames / columns);

  const frame = useSharedValue(play ? 0 : still);
  // Started once the picture is there, so a short animation is not missed.
  const [loaded, setLoaded] = useState<string | null>(null);
  const ready = loaded === sheet.key;

  const ended = useRef(onEnd);
  ended.current = onEnd;
  const end = useCallback(() => ended.current?.(), []);

  useEffect(() => {
    if (waiting) {
      frame.value = play ? 0 : still;
      return;
    }
    if (!play) {
      frame.value = still;
      if (playback !== "loop") end();
      return;
    }
    if (!ready) return;
    const pass = { duration: (frames / (fps * speed)) * 1000, easing: Easing.linear };
    const options = { ...pass, reduceMotion: ReduceMotion.Never };
    frame.value = 0;
    frame.value =
      playback === "loop"
        ? withRepeat(withTiming(frames, options), -1, false, undefined, ReduceMotion.Never)
        : withTiming(frames, options, (finished) => {
            "worklet";
            if (!finished) return;
            if (playback === "once") frame.value = still;
            scheduleOnRN(end);
          });
    return () => cancelAnimation(frame);
  }, [play, waiting, ready, frames, fps, speed, playback, still, frame, end]);

  // The sheet sits centred in its clip, which no layout direction can move.
  const offset = useAnimatedStyle(() => {
    const index = Math.max(0, Math.min(frames - 1, Math.floor(frame.value)));
    return {
      transform: [
        { translateX: ((columns - 1) / 2 - (index % columns)) * width },
        { translateY: ((rows - 1) / 2 - Math.floor(index / columns)) * height },
      ],
    };
  }, [frames, columns, rows, width, height]);

  return (
    <View
      accessible={label !== undefined}
      accessibilityRole={label === undefined ? undefined : "image"}
      accessibilityLabel={label}
      aria-hidden={label === undefined}
      pointerEvents="none"
      style={[{ width: size, height: size, opacity: waiting ? 0 : 1 }, style]}
    >
      <View
        style={{
          position: "absolute",
          // The pack's anchor stays where it is when cells are not square.
          marginLeft: (size - width) * anchor.x,
          marginTop: (size - height) * anchor.y,
          width,
          height,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          transform: [{ scaleX: mirrored ? -1 : 1 }],
        }}
      >
        <Animated.View style={[{ width: width * columns, height: height * rows }, offset]}>
          <Image
            key={sheet.key}
            source={sheet.source}
            contentFit="fill"
            style={{ width: width * columns, height: height * rows }}
            onLoad={() => setLoaded(sheet.key)}
          />
        </Animated.View>
      </View>
    </View>
  );
}

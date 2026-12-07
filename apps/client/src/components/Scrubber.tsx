/**
 * A position in the video, set by touch, mouse or arrow keys. Time runs left to
 * right in both languages, as media timelines do.
 */
import { colors, radii, touchTarget } from "@littleloop/ui-tokens";
import { useRef, useState } from "react";
import { PanResponder, Platform, StyleSheet, View } from "react-native";
import { duration } from "../media/format.ts";

export function Scrubber({
  label,
  seconds,
  total,
  onChange,
}: {
  label: string;
  seconds: number;
  total: number;
  onChange: (seconds: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const from = useRef(0);
  const latest = useRef({ width, total, onChange });
  latest.current = { width, total, onChange };

  const move = (x: number) => {
    const { width, total, onChange } = latest.current;
    if (width > 0) onChange(Math.min(1, Math.max(0, x / width)) * total);
  };
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        from.current = event.nativeEvent.locationX;
        move(from.current);
      },
      onPanResponderMove: (_, gesture) => move(from.current + gesture.dx),
    }),
  );

  const step = Math.max(total / 50, 0.5);
  const keys: Record<string, number> = {
    ArrowLeft: seconds - step,
    ArrowDown: seconds - step,
    ArrowRight: seconds + step,
    ArrowUp: seconds + step,
    Home: 0,
    End: total,
  };
  const percent = total > 0 ? (seconds / total) * 100 : 0;

  return (
    <View
      {...pan.panHandlers}
      // React Native Web forwards key presses; touch platforms ignore this.
      {...({
        onKeyDown: (event: { key: string; preventDefault: () => void }) => {
          const next = keys[event.key];
          if (next === undefined) return;
          event.preventDefault();
          onChange(Math.min(total, Math.max(0, next)));
        },
      } as object)}
      tabIndex={0}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(total)}
      aria-valuenow={Math.round(seconds)}
      aria-valuetext={duration(seconds * 1000)}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) =>
        onChange(
          Math.min(
            total,
            Math.max(0, seconds + (event.nativeEvent.actionName === "increment" ? step : -step)),
          ),
        )
      }
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={styles.area}
    >
      <View pointerEvents="none" style={styles.track}>
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
      <View pointerEvents="none" style={[styles.thumb, { left: (width * percent) / 100 - 12 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  area: {
    height: touchTarget.minimum,
    justifyContent: "center",
    marginHorizontal: 12,
    // Web and native spell left-to-right differently. On web, dragging the
    // handle must also not scroll the page.
    ...((Platform.OS === "web"
      ? { writingDirection: "ltr", touchAction: "none", cursor: "pointer" }
      : { direction: "ltr" }) as object),
  },
  track: {
    height: 8,
    overflow: "hidden",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
  },
  fill: { height: "100%", backgroundColor: colors.brandPlum },
  thumb: {
    position: "absolute",
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: colors.surfaceCream,
    backgroundColor: colors.brandPlum,
  },
});

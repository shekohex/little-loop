/**
 * One page at a time, moved by a vertical swipe or mouse drag, a wheel or
 * trackpad gesture, or the arrow keys. It never waits for what is on a page, so
 * a slow or broken video cannot hold the child there. Only the pages near the
 * current one exist.
 *
 * A page counts as turned the moment the gesture decides it, not when the slide
 * has finished: what was playing must stop at once, and a second swipe in the
 * middle of the first must not leave it playing.
 */
import {
  type ComponentRef,
  type ReactNode,
  type Ref,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";

export interface PagerHandle {
  /** 1 is the next page, -1 the previous one. */
  readonly step: (by: 1 | -1) => void;
  /** On to the next page by itself, but never from under a finger. */
  readonly advance: () => void;
}

const slideMs = 220;
/** A finger that never moved this far was a tap. */
const tapSlop = 10;
/** A drag this far, as a share of the page, or this fast turns the page. */
const turnDistance = 0.15;
const turnSpeed = 0.35;
/** Wheel travel that turns a page, and the quiet that ends one gesture. */
const wheelDistance = 40;
const wheelQuietMs = 220;

// Stops the browser scrolling, refreshing or selecting under a drag.
const noBrowserGestures = (
  Platform.OS === "web" ? { touchAction: "none", userSelect: "none", cursor: "grab" } : {}
) as ViewStyle;

export function Pager({
  ref,
  count,
  index,
  onIndex,
  onTap,
  onGesture,
  onDrag,
  active,
  slide,
  renderPage,
  layers,
  overlay,
}: {
  ref: Ref<PagerHandle>;
  count: number;
  index: number;
  /** The pager is going to another page. */
  onIndex: (index: number) => void;
  onTap: () => void;
  /** Called while the browser still counts it as the person's own action. */
  onGesture: () => void;
  /** A drag has taken the current page more than half out of sight, or brought it back. */
  onDrag: (away: boolean) => void;
  /** Listen to the keyboard and wheel only while this screen is in front. */
  active: boolean;
  /** How a page turns: with a bounce, plainly, or at once. */
  slide: "spring" | "ease" | "none";
  renderPage: (index: number) => ReactNode;
  /** Drawn over their pages, in an order that never changes, so none is moved about. */
  layers: ReadonlyArray<{ key: number; page: number; node: ReactNode }>;
  /** Drawn over the current page and moves with it. */
  overlay: ReactNode;
}) {
  const [height, setHeight] = useState(0);
  const position = useRef(new Animated.Value(index)).current;
  /** Where the pager is heading, which the next step counts from. */
  const target = useRef(index);
  /** The page last reported, or last given. */
  const known = useRef(index);
  const dragging = useRef(false);
  /** This touch has moved, so it is no tap even if it ends where it began. */
  const strayed = useRef(false);
  const away = useRef(false);
  /** A video ended under a finger. */
  const pending = useRef(false);
  const node = useRef<ComponentRef<typeof View>>(null);

  // Everything the long-lived listeners need, as it is now.
  const now = useRef({ count, height, slide, onIndex, onTap, onGesture, onDrag });
  now.current = { count, height, slide, onIndex, onTap, onGesture, onDrag };

  const moves = useRef(
    (() => {
      const goTo = (wanted: number) => {
        const page = Math.max(0, Math.min(now.current.count - 1, wanted));
        target.current = page;
        if (page !== known.current) {
          known.current = page;
          now.current.onIndex(page);
        }
        position.stopAnimation();
        if (now.current.slide === "none") {
          position.setValue(page);
          return;
        }
        const useNativeDriver = Platform.OS !== "web";
        const motion =
          now.current.slide === "spring"
            ? Animated.spring(position, {
                toValue: page,
                stiffness: 210,
                damping: 21,
                mass: 1,
                // In pages.
                restDisplacementThreshold: 0.004,
                restSpeedThreshold: 0.04,
                useNativeDriver,
              })
            : Animated.timing(position, {
                toValue: page,
                duration: slideMs,
                easing: Easing.out(Easing.cubic),
                useNativeDriver,
              });
        motion.start();
      };
      const step = (by: number) => goTo(target.current + by);
      const advance = () => {
        if (dragging.current) pending.current = true;
        else step(1);
      };
      /** The finger is gone: go where it asked, or on if the video ended meanwhile. */
      const drop = (by: number) => {
        dragging.current = false;
        away.current = false;
        const ended = pending.current;
        pending.current = false;
        step(by === 0 && ended ? 1 : by);
        now.current.onDrag(false);
      };
      return { goTo, step, advance, drop };
    })(),
  ).current;

  useImperativeHandle(ref, () => ({ step: moves.step, advance: moves.advance }), [moves]);

  // Moved from outside: a video picked in the gallery, or one removed from the list.
  useEffect(() => {
    if (index === known.current) return;
    position.stopAnimation();
    position.setValue(index);
    target.current = index;
    known.current = index;
  }, [index, position]);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => {
        if (!dragging.current) strayed.current = false;
        return false;
      },
      // A drag that begins on a button still turns the page.
      onMoveShouldSetPanResponderCapture: (_, drag) => {
        const taken = Math.abs(drag.dy) > 12;
        if (taken) strayed.current = true;
        return taken;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        dragging.current = true;
        position.stopAnimation();
      },
      onPanResponderMove: (_, drag) => {
        if (Math.abs(drag.dy) >= tapSlop || Math.abs(drag.dx) >= tapSlop) strayed.current = true;
        const { height: page, count: pages } = now.current;
        if (page <= 0) return;
        let moved = -drag.dy / page;
        const beyond = target.current + moved < 0 || target.current + moved > pages - 1;
        // Pulling past either end gives a little and springs back.
        if (beyond) moved *= 0.2;
        position.setValue(target.current + Math.max(-1, Math.min(1, moved)));
        const gone = Math.abs(moved) > 0.5;
        if (gone !== away.current) {
          away.current = gone;
          now.current.onDrag(gone);
        }
      },
      onPanResponderRelease: (_, drag) => {
        now.current.onGesture();
        const far = Math.abs(drag.dy) > now.current.height * turnDistance;
        const flicked = Math.abs(drag.vy) > turnSpeed;
        const fast = flicked && Math.abs(drag.dy) > 24;
        /** Flicked back toward where it started: they changed their mind. */
        const back = flicked && drag.vy * drag.dy < 0;
        if (!strayed.current && Math.abs(drag.dy) < tapSlop && Math.abs(drag.dx) < tapSlop) {
          now.current.onTap();
          moves.drop(0);
        } else if (!back && (far || fast) && Math.abs(drag.dy) > Math.abs(drag.dx)) {
          moves.drop(drag.dy < 0 ? 1 : -1);
        } else {
          moves.drop(0);
        }
      },
      onPanResponderTerminate: () => moves.drop(0),
    }),
  ).current;

  useEffect(() => {
    if (Platform.OS !== "web" || !active) return;
    const surface = node.current as unknown as HTMLElement | null;

    const onKey = (event: KeyboardEvent) => {
      const by =
        event.key === "ArrowDown" || event.key === "PageDown"
          ? 1
          : event.key === "ArrowUp" || event.key === "PageUp"
            ? -1
            : null;
      if (by === null) return;
      event.preventDefault();
      if (event.repeat) return;
      now.current.onGesture();
      moves.step(by);
    };

    let travel = 0;
    let turned = false;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    // A trackpad keeps sending events after the fingers lift: they are all one
    // gesture, and one gesture turns one page.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      clearTimeout(quiet);
      quiet = setTimeout(() => {
        travel = 0;
        turned = false;
      }, wheelQuietMs);
      if (turned) return;
      // Firefox may count in lines rather than pixels.
      travel += event.deltaY * (event.deltaMode === 1 ? 40 : 1);
      if (Math.abs(travel) < wheelDistance) return;
      turned = true;
      moves.step(travel > 0 ? 1 : -1);
    };

    window.addEventListener("keydown", onKey);
    surface?.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      clearTimeout(quiet);
      window.removeEventListener("keydown", onKey);
      surface?.removeEventListener("wheel", onWheel);
    };
  }, [active, moves]);

  const translateY = position.interpolate({ inputRange: [0, 1], outputRange: [0, -height] });
  // One further than the neighbours, for the pictures a quick second swipe passes.
  const pages = [index - 2, index - 1, index, index + 1, index + 2].filter(
    (page) => page >= 0 && page < count,
  );
  const place = (page: number) => [styles.page, { top: page * height, height }];

  return (
    <View
      ref={node}
      style={[styles.window, noBrowserGestures]}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
      {...responder.panHandlers}
    >
      {height > 0 && (
        <Animated.View style={[styles.strip, { transform: [{ translateY }] }]}>
          {/* None may be flattened away: Android's renderer loses count of this
              strip's children, and crashes, when one stops or starts being a view. */}
          {pages.map((page) => (
            <View key={page} collapsable={false} style={place(page)} aria-hidden={page !== index}>
              {renderPage(page)}
            </View>
          ))}
          {layers.map((layer) => (
            <View
              key={`layer ${layer.key}`}
              collapsable={false}
              style={[place(layer.page), styles.layer]}
              aria-hidden={layer.page !== index}
            >
              {layer.node}
            </View>
          ))}
          <View collapsable={false} style={[place(index), styles.over]}>
            {overlay}
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  window: { flex: 1, overflow: "hidden" },
  strip: { position: "absolute", top: 0, left: 0, right: 0 },
  page: { position: "absolute", left: 0, right: 0 },
  layer: { pointerEvents: "none" },
  over: { pointerEvents: "box-none" },
});

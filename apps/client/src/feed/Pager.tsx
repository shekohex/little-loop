/**
 * One page at a time, moved by a vertical swipe or mouse drag, a wheel or
 * trackpad gesture, or the arrow keys. It never waits for what is on a page, so
 * a slow or broken video cannot hold the child there. Only the pages next to
 * the current one exist.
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
}

const slideMs = 220;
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
  active,
  slide,
  renderPage,
  current,
}: {
  ref: Ref<PagerHandle>;
  count: number;
  index: number;
  /** The pager has settled on another page. */
  onIndex: (index: number) => void;
  onTap: () => void;
  /** Called while the browser still counts it as the person's own action. */
  onGesture: () => void;
  /** Listen to the keyboard and wheel only while this screen is in front. */
  active: boolean;
  /** How a page turns: with a bounce, plainly, or at once. */
  slide: "spring" | "ease" | "none";
  renderPage: (index: number) => ReactNode;
  /** Drawn over the current page and moves with it. */
  current: ReactNode;
}) {
  const [height, setHeight] = useState(0);
  const position = useRef(new Animated.Value(index)).current;
  /** Where the pager is heading, which the next step counts from. */
  const target = useRef(index);
  const settled = useRef(index);
  const node = useRef<ComponentRef<typeof View>>(null);

  // Everything the long-lived listeners need, as it is now.
  const now = useRef({ count, height, slide, onIndex, onTap, onGesture });
  now.current = { count, height, slide, onIndex, onTap, onGesture };

  const moves = useRef(
    (() => {
      const goTo = (wanted: number) => {
        const page = Math.max(0, Math.min(now.current.count - 1, wanted));
        target.current = page;
        const arrive = () => {
          settled.current = page;
          now.current.onIndex(page);
        };
        position.stopAnimation();
        if (now.current.slide === "none") {
          position.setValue(page);
          arrive();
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
                // In pages. Close enough counts as arrived, so the video starts.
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
        motion.start(({ finished }) => finished && arrive());
      };
      return { goTo, step: (by: number) => goTo(target.current + by) };
    })(),
  ).current;

  useImperativeHandle(ref, () => ({ step: moves.step }), [moves]);

  // The list changed under us, for example a video was removed.
  useEffect(() => {
    if (index === settled.current) return;
    position.stopAnimation();
    position.setValue(index);
    target.current = index;
    settled.current = index;
  }, [index, position]);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // A drag that begins on a button still turns the page.
      onMoveShouldSetPanResponderCapture: (_, drag) => Math.abs(drag.dy) > 12,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => position.stopAnimation(),
      onPanResponderMove: (_, drag) => {
        const { height: page, count: pages } = now.current;
        if (page <= 0) return;
        let moved = -drag.dy / page;
        const beyond = target.current + moved < 0 || target.current + moved > pages - 1;
        // Pulling past either end gives a little and springs back.
        if (beyond) moved *= 0.2;
        position.setValue(target.current + Math.max(-1, Math.min(1, moved)));
      },
      onPanResponderRelease: (_, drag) => {
        now.current.onGesture();
        const far = Math.abs(drag.dy) > now.current.height * turnDistance;
        const fast = Math.abs(drag.vy) > turnSpeed && Math.abs(drag.dy) > 24;
        if (Math.abs(drag.dy) < 10 && Math.abs(drag.dx) < 10) {
          now.current.onTap();
          moves.step(0);
        } else if ((far || fast) && Math.abs(drag.dy) > Math.abs(drag.dx)) {
          moves.step(drag.dy < 0 ? 1 : -1);
        } else {
          moves.step(0);
        }
      },
      onPanResponderTerminate: () => moves.step(0),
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
  const pages = [index - 1, index, index + 1].filter((page) => page >= 0 && page < count);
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
          {pages.map((page) => (
            <View key={page} style={place(page)} aria-hidden={page !== index}>
              {renderPage(page)}
            </View>
          ))}
          <View style={[place(index), styles.over]}>{current}</View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  window: { flex: 1, overflow: "hidden" },
  strip: { position: "absolute", top: 0, left: 0, right: 0 },
  page: { position: "absolute", left: 0, right: 0 },
  over: { pointerEvents: "box-none" },
});

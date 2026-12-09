/**
 * Wraps the child screens: once the session's time is used up, nothing but the
 * "time's up" screen is there, so playback stops with it.
 */
import { Trans } from "@lingui/react/macro";
import { colors } from "@littleloop/ui-tokens";
import { useFocusEffect, useRouter } from "expo-router";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useChildren } from "../children/ChildrenProvider.tsx";
import { Button } from "../components/Button.tsx";
import { ChildNotice } from "../components/ChildNotice.tsx";
import { Icon } from "../components/Icon.tsx";
import { Loading } from "../components/Status.tsx";
import { type Allowance, isUp, readAllowance, spend } from "./allowance.ts";

const tickMs = 1000;
/** A gap longer than this means the device slept, not that anyone watched. */
const longestTickMs = 5000;

const Spend = createContext<(milliseconds: number) => void>(() => {});

/** Whose record counts: a child's own with several, the device's with one. */
const useScope = () => {
  const { watching, scopeOf } = useChildren();
  return scopeOf(watching);
};

/** Counts time against the session while `watching` is true. */
export const useCountViewing = (watching: boolean) => {
  const charge = useContext(Spend);
  useEffect(() => {
    if (!watching) return;
    // A monotonic clock: changing the device's time changes nothing.
    let mark = performance.now();
    const tick = () => {
      const now = performance.now();
      charge(Math.min(now - mark, longestTickMs));
      mark = now;
    };
    const timer = setInterval(tick, tickMs);
    return () => {
      clearInterval(timer);
      tick();
    };
  }, [watching, charge]);
};

/** Screen 08. */
function TimesUp() {
  const router = useRouter();
  const { watching, manage } = useChildren();
  return (
    <SafeAreaView style={styles.page}>
      <ChildNotice
        picture="sleeping-elephant"
        title={<Trans>Time's up</Trans>}
        detail={<Trans>That's all for now. Time for a rest!</Trans>}
      >
        <Button
          look="outline"
          label={<Trans>For grown-ups</Trans>}
          icon={(color) => <Icon name="lockKeyhole" color={color} />}
          onPress={() => {
            // The grown-up lands on this child's limit.
            if (watching) manage(watching.id);
            router.push({ pathname: "/unlock", params: { next: "/viewing-time" } });
          }}
        />
      </ChildNotice>
    </SafeAreaView>
  );
}

export function ViewingTimeGate({ children }: { children: ReactNode }) {
  const scope = useScope();
  const [allowance, setAllowance] = useState<Allowance | null>(null);
  const latest = useRef(allowance);

  const show = useCallback((next: Allowance) => {
    latest.current = next;
    setAllowance(next);
  }, []);

  // The parent screens may have started a new session since this was last seen.
  useFocusEffect(
    useCallback(() => {
      // Another child's record must not be shown while this one is read.
      latest.current = null;
      setAllowance(null);
      void readAllowance(scope).then(show);
    }, [show, scope]),
  );

  const charge = useCallback(
    (milliseconds: number) => {
      if (latest.current) void spend(latest.current, milliseconds, scope).then(show);
    },
    [show, scope],
  );

  if (!allowance) return <Loading />;
  if (isUp(allowance)) return <TimesUp />;
  return <Spend.Provider value={charge}>{children}</Spend.Provider>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surfaceCream },
});

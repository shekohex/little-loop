/**
 * For the grown-up only: whether Android will ask for the phone's PIN when the
 * app is unpinned with the system's gesture, and how to make it ask.
 */
import { Trans } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useFocusEffect } from "expo-router";
import { type ReactNode, useCallback, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { protection } from "../pinning/native";
import { isProtected, type Protection } from "../pinning/protection.ts";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

/** Read again on every return: the answer changes in Android's settings. */
export const useProtection = () => {
  const [state, setState] = useState(protection);
  useFocusEffect(
    useCallback(() => {
      setState(protection());
      const subscription = AppState.addEventListener("change", (next) => {
        if (next === "active") setState(protection());
      });
      return () => subscription.remove();
    }, []),
  );
  return state;
};

function Step({ number, children }: { number: number; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <Txt size="supporting" weight="label">
        {number}.
      </Txt>
      <Txt size="supporting" style={styles.grow}>
        {children}
      </Txt>
    </View>
  );
}

function Why({ screenLock, lockOnUnpin }: Protection) {
  if (!screenLock) {
    return (
      <Trans>
        This phone has no screen lock, so anyone who swipes up and holds can unpin LittleLoop and
        use the phone.
      </Trans>
    );
  }
  return lockOnUnpin === "off" ? (
    <Trans>
      “Ask for PIN before unpinning” is off, so anyone who swipes up and holds can unpin LittleLoop
      and use the phone.
    </Trans>
  ) : (
    <Trans>
      LittleLoop can't tell whether this phone asks for your PIN when it's unpinned. Please check.
    </Trans>
  );
}

export function PinProtection({ state }: { state: Protection }) {
  if (isProtected(state)) {
    return (
      <View style={[styles.box, styles.good]}>
        <View style={styles.row}>
          <Icon name="check" size={20} color={colors.onMintAndButter} />
          <Txt weight="label" color={colors.onMintAndButter} style={styles.grow}>
            <Trans>Unpinning asks for the phone's screen lock</Trans>
          </Txt>
        </View>
      </View>
    );
  }
  // Without a screen lock there is one step more, and it comes first.
  const first = state.screenLock ? 0 : 1;
  return (
    <View style={[styles.box, styles.warn]} role="alert">
      <View style={styles.row}>
        <Icon name="alert" size={20} color={colors.onMintAndButter} />
        <Txt weight="label" color={colors.onMintAndButter} style={styles.grow}>
          <Trans>A swipe can get out of LittleLoop</Trans>
        </Txt>
      </View>
      <Txt size="supporting">
        <Why {...state} />
      </Txt>
      {!state.screenLock && (
        <Step number={1}>
          <Trans>In Android's settings, set a screen lock: a PIN, pattern or password.</Trans>
        </Step>
      )}
      <Step number={first + 1}>
        <Trans>
          Open Settings › Security & privacy › More security & privacy › App pinning. On Samsung:
          Security and privacy › More security settings (or Other security settings) › Pin app.
        </Trans>
      </Step>
      <Step number={first + 2}>
        <Trans>Turn it on, then turn on “Ask for PIN before unpinning”.</Trans>
      </Step>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.s, padding: spacing.m, borderRadius: radii.card },
  good: { backgroundColor: colors.brandMint },
  warn: { backgroundColor: `${colors.brandButter}80` },
  row: { flexDirection: "row", alignItems: "flex-start", gap: spacing.s },
  grow: { flex: 1 },
});

/** An import's way to the library, ticked off as it goes. */
import { useLingui } from "@lingui/react/macro";
import type { Import } from "@littleloop/shared";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { StyleSheet, View } from "react-native";
import { Pulse } from "../motion/Pulse.tsx";
import { Tick } from "../motion/Tick.tsx";
import { Txt } from "./Txt.tsx";

const order = ["probing", "queued", "downloading", "processing", "draft"] as const;

export function ImportSteps({ state }: { state: Import["state"] }) {
  const { t } = useLingui();
  const names: Record<(typeof order)[number], string> = {
    probing: t`Link checked`,
    queued: t`Waiting its turn`,
    downloading: t`Downloading`,
    processing: t`Preparing the video`,
    draft: t`Saved as draft`,
  };
  const reached = order.indexOf(state as (typeof order)[number]);
  return (
    <View role="list" aria-label={t`Import steps`} style={styles.steps}>
      {order.map((step, index) => {
        const done = index < reached || state === "draft";
        const current = index === reached && !done;
        return (
          <View
            key={step}
            role="listitem"
            aria-current={current ? "step" : undefined}
            style={styles.step}
          >
            <View style={styles.mark}>
              {done ? (
                <Tick size={24} />
              ) : current ? (
                <Pulse>
                  <View style={styles.now} />
                </Pulse>
              ) : (
                <View style={styles.later} />
              )}
            </View>
            <Txt weight={current ? "heading" : "body"} style={!done && !current && styles.faded}>
              {names[step]}
            </Txt>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  steps: {
    gap: spacing.s,
    padding: spacing.l,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182714",
  },
  step: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  mark: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  now: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.brandPlum },
  later: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.surfaceSand },
  faded: { opacity: 0.55 },
});

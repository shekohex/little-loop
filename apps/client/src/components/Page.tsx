/** The adult setup and PIN pages: a back button, a title, then the content. */
import { useLingui } from "@lingui/react/macro";
import { colors, spacing, touchTarget } from "@littleloop/ui-tokens";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { Icon } from "./Icon.tsx";
import { Screen } from "./Screen.tsx";
import { Txt } from "./Txt.tsx";

const steps = [1, 2, 3, 4] as const;

export type Step = (typeof steps)[number];

function StepDots({ step }: { step: Step }) {
  const { t } = useLingui();
  const total = steps.length;
  return (
    <View
      role="progressbar"
      aria-label={t`Step ${step} of ${total}`}
      aria-valuenow={step}
      aria-valuemin={1}
      aria-valuemax={total}
      style={styles.dots}
    >
      {steps.map((dot) => (
        <View key={dot} style={styles.dotItem}>
          {dot > 1 && <View style={[styles.link, dot <= step && styles.reached]} />}
          <View style={[styles.dot, dot <= step && styles.reached]} />
        </View>
      ))}
    </View>
  );
}

export function Page({
  title,
  step,
  onBack,
  children,
  footer,
  tabs,
}: {
  title?: ReactNode;
  step?: Step;
  onBack?: () => void;
  children: ReactNode;
  /** Held at the bottom. */
  footer?: ReactNode;
  /** The parent's navigation, below the scrolling part. */
  tabs?: ReactNode;
}) {
  const { t } = useLingui();
  const { isRtl } = useLocale();
  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.side}>
          {onBack && (
            <Pressable role="button" aria-label={t`Back`} style={styles.side} onPress={onBack}>
              <Icon name={isRtl ? "chevronRight" : "chevronLeft"} size={28} />
            </Pressable>
          )}
        </View>
        <Txt size="childLabel" weight="label" style={styles.title}>
          {title}
        </Txt>
        <View style={styles.side} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {step && <StepDots step={step} />}
        {children}
        {footer && <View style={styles.footer}>{footer}</View>}
      </ScrollView>
      {tabs}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.s },
  side: {
    width: touchTarget.minimum,
    height: touchTarget.minimum,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { flex: 1, textAlign: "center" },
  content: { flexGrow: 1, paddingHorizontal: spacing.xl, paddingBottom: spacing.l, gap: spacing.l },
  footer: { marginTop: "auto", gap: spacing.s },
  dots: { flexDirection: "row", justifyContent: "center", alignItems: "center" },
  dotItem: { flexDirection: "row", alignItems: "center" },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.surfaceSand },
  link: { width: 40, height: 3, backgroundColor: colors.surfaceSand },
  reached: { backgroundColor: colors.brandPlum },
});

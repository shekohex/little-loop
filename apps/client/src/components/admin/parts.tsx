/** The pieces dashboard pages are made of. */
import { Trans, useLingui } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Button } from "../Button.tsx";
import { Dialog } from "../Dialog.tsx";
import { Icon, type IconName } from "../Icon.tsx";
import { Problem } from "../Status.tsx";
import { Txt } from "../Txt.tsx";
import { useProblemText } from "./words.ts";

export function Card({
  title,
  icon,
  actions,
  children,
}: {
  title?: ReactNode;
  icon?: IconName;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.card}>
      {(title || actions) && (
        <View style={styles.cardHead}>
          {icon && <Icon name={icon} />}
          <Txt size="childLabel" weight="heading" role="heading" style={styles.grow}>
            {title}
          </Txt>
          {actions}
        </View>
      )}
      {children}
    </View>
  );
}

export type Tone = "good" | "warn" | "bad" | "neutral";

const tones: Record<Tone, { surface: string; ink: string; icon: IconName }> = {
  good: { surface: colors.brandMint, ink: colors.onMintAndButter, icon: "check" },
  warn: { surface: colors.brandButter, ink: colors.onMintAndButter, icon: "clock" },
  bad: { surface: "#C44C5526", ink: "#8C2F37", icon: "alert" },
  neutral: { surface: colors.surfaceLavender, ink: colors.textInk, icon: "minus" },
};

/** A state in words, with a mark, so colour is never the only clue. */
export function Pill({ tone, label, icon }: { tone: Tone; label: ReactNode; icon?: IconName }) {
  const look = tones[tone];
  return (
    <View style={[styles.pill, { backgroundColor: look.surface }]}>
      <Icon name={icon ?? look.icon} size={14} color={look.ink} />
      <Txt size="supporting" weight="label" color={look.ink}>
        {label}
      </Txt>
    </View>
  );
}

export function Stat({
  icon,
  value,
  label,
  detail,
  tone = "neutral",
  children,
}: {
  icon: IconName;
  value: string | number;
  label: ReactNode;
  detail?: ReactNode;
  tone?: Tone;
  children?: ReactNode;
}) {
  const look = tones[tone];
  return (
    <View style={[styles.stat, tone !== "neutral" && { backgroundColor: look.surface }]}>
      <Icon name={icon} size={30} color={colors.brandPlum} />
      <View style={styles.figures}>
        <Txt size="screenHeading" weight="heading">
          {value}
        </Txt>
        <Txt weight="label">{label}</Txt>
        {detail && <Txt size="supporting">{detail}</Txt>}
      </View>
      {children}
    </View>
  );
}

export function SmallButton({
  label,
  onPress,
  icon,
  look = "outline",
  disabled = false,
  describes,
}: {
  label: string;
  /** Read aloud instead, when the label alone doesn't say which one. */
  describes?: string;
  onPress: () => void;
  icon?: IconName;
  look?: "primary" | "outline" | "danger";
  disabled?: boolean;
}) {
  const surface =
    look === "primary" ? colors.brandPlum : look === "danger" ? colors.alertCoral : "transparent";
  const ink = look === "outline" ? colors.brandPlum : "#FFFFFF";
  return (
    <Pressable
      role="button"
      aria-label={describes ?? label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.small,
        { backgroundColor: surface, borderColor: look === "outline" ? colors.brandPlum : surface },
        disabled && styles.off,
      ]}
    >
      {icon && <Icon name={icon} size={18} color={ink} />}
      <Txt size="supporting" weight="label" color={ink}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** The "⋯" at the end of a row. */
export function More({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable role="button" aria-label={label} onPress={onPress} style={styles.more}>
      <Icon name="more" />
    </Pressable>
  );
}

export function Filters<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Value;
  options: ReadonlyArray<{ value: Value; label: string }>;
  onChange: (value: Value) => void;
}) {
  return (
    <View role="radiogroup" aria-label={label} style={styles.filters}>
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <Pressable
            key={option.value}
            role="radio"
            aria-checked={chosen}
            onPress={() => onChange(option.value)}
            style={[styles.filter, chosen && styles.filterChosen]}
          >
            <Txt weight="label" color={chosen ? colors.onPlum : colors.textInk}>
              {option.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Runs a change, and keeps what went wrong to show next to it. */
export const useChange = () => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const describe = useProblemText();
  const run = async (change: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await change();
      setBusy(false);
      return true;
    } catch (error) {
      setProblem(describe(error));
      setBusy(false);
      return false;
    }
  };
  return { busy, problem, run, clear: () => setProblem(null) };
};

/** Says what will happen, then does it only when asked again. */
export function Confirm({
  title,
  confirm,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  confirm: string;
  onConfirm: () => Promise<unknown>;
  onCancel: () => void;
  children: ReactNode;
}) {
  const { busy, problem, run } = useChange();
  return (
    <Dialog title={title} onDismiss={onCancel}>
      {children}
      {problem && <Problem>{problem}</Problem>}
      <Button
        label={confirm}
        busy={busy}
        onPress={async () => {
          if (await run(onConfirm)) onCancel();
        }}
      />
      <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={onCancel} />
    </Dialog>
  );
}

export function Toggle({
  label,
  value,
  disabled = false,
  onChange,
}: {
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Pressable
      role="switch"
      aria-label={label}
      aria-checked={value}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={styles.toggleArea}
    >
      <View style={[styles.toggle, value && styles.toggleOn, disabled && styles.off]}>
        <View style={styles.knob} />
      </View>
    </Pressable>
  );
}

export function Bar({ fraction, label }: { fraction: number; label: string }) {
  const percent = Math.min(100, Math.max(0, Math.round(fraction * 100)));
  const { t } = useLingui();
  return (
    <View style={styles.barRow}>
      <View
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        style={styles.track}
      >
        <View style={[styles.done, { width: `${percent}%` }]} />
      </View>
      <Txt size="supporting" weight="label">
        {t`${percent}%`}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.m,
    padding: spacing.l,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#2218271F",
    backgroundColor: "#FFFFFF",
  },
  cardHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.s },
  grow: { flex: 1 },
  figures: { flex: 1, alignItems: "flex-start" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: spacing.xs,
    paddingHorizontal: spacing.s,
    borderRadius: 999,
  },
  stat: {
    flex: 1,
    minWidth: 200,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.l,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#2218271F",
    backgroundColor: "#FFFFFF",
  },
  small: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.m,
    borderRadius: radii.control,
    borderWidth: 1.5,
  },
  off: { opacity: 0.45 },
  more: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  filters: { flexDirection: "row", flexShrink: 1, flexWrap: "wrap", gap: spacing.s },
  filter: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: spacing.l,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: "#22182733",
  },
  filterChosen: { backgroundColor: colors.brandPlum, borderColor: colors.brandPlum },
  barRow: { flexDirection: "row", alignItems: "center", gap: spacing.s },
  track: {
    flex: 1,
    height: 12,
    overflow: "hidden",
    borderRadius: 6,
    backgroundColor: colors.surfaceSand,
  },
  done: { height: 12, backgroundColor: colors.brandPlum },
  toggleArea: { minWidth: 56, minHeight: 44, alignItems: "center", justifyContent: "center" },
  // A row, so "on" is at the far end in both reading directions.
  toggle: {
    width: 48,
    height: 28,
    flexDirection: "row",
    justifyContent: "flex-start",
    padding: 3,
    borderRadius: 14,
    backgroundColor: "#22182759",
  },
  toggleOn: { justifyContent: "flex-end", backgroundColor: colors.brandPlum },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: "#FFFFFF" },
});

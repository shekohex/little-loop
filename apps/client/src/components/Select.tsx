/** One choice from a list, shown as a button until it is opened. */
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Dialog } from "./Dialog.tsx";
import { Icon, type IconName } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

export function Select<Value extends string>({
  label,
  value,
  options,
  onChange,
  icon,
  compact = false,
}: {
  label: string;
  value: Value;
  options: ReadonlyArray<{ readonly value: Value; readonly label: string }>;
  onChange: (value: Value) => void;
  icon?: IconName;
  /** A filter pill rather than a form control. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const chosen = options.find((option) => option.value === value)?.label ?? "";
  return (
    <>
      <Pressable
        role="button"
        aria-label={`${label}: ${chosen}`}
        aria-expanded={open}
        onPress={() => setOpen(true)}
        style={[styles.button, compact && styles.compact]}
      >
        {icon && <Icon name={icon} />}
        <Txt weight="label" style={!compact && styles.grow} numberOfLines={1}>
          {chosen}
        </Txt>
        <Icon name="chevronDown" size={20} />
      </Pressable>
      {open && (
        <Dialog title={label} onDismiss={() => setOpen(false)}>
          <View role="radiogroup" aria-label={label} style={styles.options}>
            {options.map((option) => (
              <Pressable
                key={option.value}
                role="radio"
                aria-checked={option.value === value}
                onPress={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                style={[styles.option, option.value === value && styles.chosen]}
              >
                <Txt weight="label" style={styles.grow}>
                  {option.label}
                </Txt>
                {option.value === value && <Icon name="check" />}
              </Pressable>
            ))}
          </View>
        </Dialog>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingHorizontal: spacing.l,
    borderWidth: 1.5,
    borderColor: "#22182740",
    borderRadius: radii.control,
    backgroundColor: "#FFFFFF",
  },
  compact: { minHeight: touchTarget.minimum, borderRadius: 999, paddingHorizontal: spacing.m },
  grow: { flex: 1 },
  options: { gap: spacing.xs },
  option: {
    minHeight: touchTarget.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    borderRadius: radii.control,
  },
  chosen: { backgroundColor: colors.brandMint },
});

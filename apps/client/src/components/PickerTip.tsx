/**
 * iPhone and iPad web: Safari converts every video taken from the photo library
 * before its picker closes, which takes minutes for several. A page cannot ask
 * for the originals (no `accept` value changes it), but the person can, in the
 * picker itself, and the system remembers the choice.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { devicePlatform } from "../device/platform";
import { deviceStore } from "../device/store";
import { Button } from "./Button.tsx";
import { Txt } from "./Txt.tsx";

const key = "littleloop.picker-tip";

export function PickerTip() {
  const { t } = useLingui();
  const [open, setOpen] = useState<boolean | null>(null);
  const platform = devicePlatform();
  const apple = platform === "iphone" || platform === "ipad";

  useEffect(() => {
    if (!apple) return;
    void deviceStore
      .get(key)
      .then((hidden) => setOpen(hidden === null))
      .catch(() => setOpen(true));
  }, [apple]);

  if (!apple || open === null) return null;

  const show = (next: boolean) => {
    setOpen(next);
    void (next ? deviceStore.remove(key) : deviceStore.set(key, "hidden")).catch(() => {});
  };

  if (!open) {
    return <Button look="quiet" label={t`Slow after you choose?`} onPress={() => show(true)} />;
  }
  return (
    <View style={styles.tip}>
      <Txt weight="label">
        <Trans>Make your videos arrive at once</Trans>
      </Txt>
      <Txt size="supporting">
        <Trans>
          Your device converts every video before the picker closes, which can take minutes. Change
          that once: in the picker tap ⋯, then Options, and under Format choose Current. Your
          originals arrive right away, and the choice is remembered.
        </Trans>
      </Txt>
      <Button look="quiet" label={t`Got it`} onPress={() => show(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  tip: {
    gap: spacing.s,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
});

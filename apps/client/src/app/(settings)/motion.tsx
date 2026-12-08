/** How lively the app is, for the whole household. Paired devices follow it. */
import { Trans, useLingui } from "@lingui/react/macro";
import type { MotionSettings } from "@littleloop/shared/sprites";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { Redirect } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../../account/AccountProvider.tsx";
import { Toggle } from "../../components/admin/parts.tsx";
import { Page } from "../../components/Page.tsx";
import { Problem } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { useBack } from "../../media/useLoad.ts";
import { useMotion } from "../../motion/MotionProvider.tsx";
import { useToast } from "../../motion/Toast.tsx";
import { Sprite } from "../../sprites/Sprite.tsx";

function Row({
  label,
  detail,
  value,
  disabled,
  onChange,
}: {
  label: string;
  detail: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.grow}>
        <Txt weight="label">{label}</Txt>
        <Txt size="supporting">{detail}</Txt>
      </View>
      <Toggle label={label} value={value} disabled={disabled} onChange={onChange} />
    </View>
  );
}

export default function MotionAndCelebrations() {
  const { t } = useLingui();
  const back = useBack("/settings");
  const toast = useToast();
  const { account } = useAccount();
  const { settings, reduced, save, haptic } = useMotion();
  const [failed, setFailed] = useState(false);

  // A child's device follows the household; there is nothing to choose on it.
  if (account.status !== "member") return <Redirect href="/settings" />;

  const change = async (patch: Partial<MotionSettings>) => {
    setFailed(false);
    haptic("tap");
    try {
      await save({ ...settings, ...patch });
      toast(t`Saved. Your child's devices will follow.`);
    } catch {
      setFailed(true);
    }
  };
  const { calm } = settings;

  return (
    <Page title={<Trans>Motion & celebrations</Trans>} onBack={back}>
      <View style={styles.scene}>
        <Sprite slot="mascot.idle" size={130} />
        <Sprite slot="celebrate.hop" size={100} />
      </View>
      {reduced && (
        <Txt role="status" weight="label" style={styles.notice}>
          <Trans>This device asks for less motion, so it stays calm whatever is chosen here.</Trans>
        </Txt>
      )}
      <View style={[styles.card, calm && styles.calm]}>
        <Row
          label={t`Calm mode`}
          detail={t`Only gentle fades and still pictures.`}
          value={calm}
          onChange={(next) => change({ calm: next })}
        />
      </View>
      <View style={styles.card}>
        <Row
          label={t`Mascot animations`}
          detail={t`The elephant and the chick move.`}
          value={!calm && settings.mascot}
          disabled={calm}
          onChange={(mascot) => change({ mascot })}
        />
        <Row
          label={t`Confetti and celebrations`}
          detail={t`A little party when something goes well.`}
          value={!calm && settings.celebrations}
          disabled={calm}
          onChange={(celebrations) => change({ celebrations })}
        />
        <Row
          label={t`Vibration feedback`}
          detail={t`A small tap on phones and tablets.`}
          value={!calm && settings.haptics}
          disabled={calm}
          onChange={(haptics) => change({ haptics })}
        />
        <Row
          label={t`Screen transitions`}
          detail={t`Screens and cards slide and spring.`}
          value={!calm && settings.transitions}
          disabled={calm}
          onChange={(transitions) => change({ transitions })}
        />
      </View>
      {failed && (
        <Problem>
          <Trans>We couldn't save the changes. Try again.</Trans>
        </Problem>
      )}
      <Txt size="supporting" style={styles.centred}>
        <Trans>
          These are for your whole household. A device's reduce-motion setting always wins.
        </Trans>
      </Txt>
    </Page>
  );
}

const styles = StyleSheet.create({
  scene: { flexDirection: "row", justifyContent: "center", alignItems: "flex-end" },
  card: {
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182718",
  },
  calm: { backgroundColor: colors.surfaceLavender },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  grow: { flex: 1 },
  centred: { textAlign: "center" },
  notice: {
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.brandButter,
    textAlign: "center",
  },
});

/** What the device does when a video ends: the next one, or the same one again. */
import { Trans, useLingui } from "@lingui/react/macro";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAccount } from "../../account/AccountProvider.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { isDeviceOutdated } from "../../backend/errors.ts";
import { useChildren } from "../../children/ChildrenProvider.tsx";
import { ChildSwitcher } from "../../components/ChildSwitcher.tsx";
import { Icon, type IconName } from "../../components/Icon.tsx";
import { Illustrated } from "../../components/Illustrated.tsx";
import { Page } from "../../components/Page.tsx";
import { Loading, Problem, Unreachable } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { useBack } from "../../media/useLoad.ts";
import { Tick } from "../../motion/Tick.tsx";
import { Sprite } from "../../sprites/Sprite.tsx";
import { type VideoEnd, videoEndChoices } from "../../viewing/videoEnd.ts";

const icons: Record<VideoEnd, IconName> = { next: "chevronsUp", again: "replay" };

function Choice({
  value,
  chosen,
  onPress,
}: {
  value: VideoEnd;
  chosen: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      role="radio"
      aria-checked={chosen}
      onPress={onPress}
      style={[styles.choice, chosen && styles.chosen]}
    >
      <View style={[styles.mark, chosen && styles.markChosen]}>
        {chosen && <Icon name="check" size={18} color={colors.onPlum} />}
      </View>
      <View style={styles.grow}>
        <Txt size="childLabel" weight="label">
          {value === "next" ? <Trans>Play the next video</Trans> : <Trans>Play it again</Trans>}
        </Txt>
        <Txt size="supporting">
          {value === "next" ? (
            <Trans>Moves on by itself, and stops after the last one.</Trans>
          ) : (
            <Trans>The same video repeats until your child swipes on.</Trans>
          )}
        </Txt>
      </View>
      <Icon name={icons[value]} size={28} />
    </Pressable>
  );
}

export default function WhenAVideoEnds() {
  const { t } = useLingui();
  const backend = useBackend();
  const { account } = useAccount();
  const { managed, scopeOf, loaded } = useChildren();
  const scope = scopeOf(managed);
  // A child device has no household of its own to name: it only ever sets its own.
  const householdId = account.status === "member" ? (account.member.householdId ?? "") : "";
  const back = useBack("/settings");
  const [chosen, setChosen] = useState<VideoEnd | null>(null);
  const [saved, setSaved] = useState(0);
  const [failed, setFailed] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  /** The child's device runs an app from before this could be chosen. */
  const [outdated, setOutdated] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!loaded || attempt < 0) return;
      setSaved(0);
      setFailed(false);
      void backend.settings
        .videoEnd(householdId, scope)
        .then((value) => {
          setChosen(value);
          setUnreachable(false);
          setOutdated(false);
        })
        .catch((error: unknown) =>
          isDeviceOutdated(error) ? setOutdated(true) : setUnreachable(true),
        );
    }, [backend, householdId, scope, loaded, attempt]),
  );

  if (outdated) {
    return (
      <Page title={<Trans>Playback</Trans>} onBack={back}>
        <Illustrated
          picture="empty-child-mode"
          title={<Trans>Update LittleLoop on your child's device</Trans>}
          detail={<Trans>Then you can choose here what happens when a video ends.</Trans>}
        />
      </Page>
    );
  }

  if (!chosen)
    return unreachable ? <Unreachable onRetry={() => setAttempt((n) => n + 1)} /> : <Loading />;

  const choose = async (value: VideoEnd) => {
    setFailed(false);
    try {
      setChosen(await backend.settings.saveVideoEnd(householdId, value, scope));
      setSaved((n) => n + 1);
    } catch (error) {
      if (isDeviceOutdated(error)) setOutdated(true);
      else setFailed(true);
    }
  };

  return (
    <Page title={<Trans>Playback</Trans>} onBack={back}>
      <View style={styles.scene}>
        <Sprite slot="mascot.idle" size={130} />
      </View>
      <ChildSwitcher />
      <Txt size="screenHeading" weight="heading" role="heading">
        <Trans>When a video ends</Trans>
      </Txt>
      <View role="radiogroup" aria-label={t`When a video ends`} style={styles.choices}>
        {videoEndChoices.map((value) => (
          <Choice
            key={value}
            value={value}
            chosen={chosen === value}
            onPress={() => choose(value)}
          />
        ))}
      </View>
      {saved > 0 && (
        <View style={styles.done}>
          <Tick key={saved} />
          <Txt role="status" weight="label">
            <Trans>Saved.</Trans>
          </Txt>
        </View>
      )}
      {failed && (
        <Problem>
          <Trans>We couldn't save the changes. Try again.</Trans>
        </Problem>
      )}
      <Txt size="supporting" style={styles.centred}>
        <Trans>This is for this device. The session limit still ends the watching.</Trans>
      </Txt>
    </Page>
  );
}

const styles = StyleSheet.create({
  scene: { alignItems: "center" },
  choices: { gap: spacing.s },
  choice: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.l,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182720",
  },
  chosen: { backgroundColor: "#A5F3D366", borderColor: colors.brandPlum },
  grow: { flex: 1 },
  mark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#22182766",
    alignItems: "center",
    justifyContent: "center",
  },
  markChosen: { backgroundColor: colors.brandPlum, borderColor: colors.brandPlum },
  done: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: spacing.s },
  centred: { textAlign: "center" },
});

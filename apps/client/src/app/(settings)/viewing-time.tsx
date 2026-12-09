/**
 * Screen 22: how long a session on this device lasts. It is behind the PIN like
 * every parent screen, and the only place a new session can be started.
 */
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAccount } from "../../account/AccountProvider.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { useChildren } from "../../children/ChildrenProvider.tsx";
import { Button } from "../../components/Button.tsx";
import { ChildSwitcher } from "../../components/ChildSwitcher.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Page } from "../../components/Page.tsx";
import { Loading, Unreachable } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { art } from "../../media/artwork.ts";
import { useBack } from "../../media/useLoad.ts";
import { Tick } from "../../motion/Tick.tsx";
import { type Allowance, isUp, limitChoices } from "../../viewing/allowance.ts";

function Choice({
  minutes,
  chosen,
  onPress,
}: {
  minutes: number | null;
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
      <Txt size="childLabel" weight="label">
        {minutes === null ? (
          <Trans>No limit</Trans>
        ) : (
          <Plural value={minutes} one="# minute" other="# minutes" />
        )}
      </Txt>
    </Pressable>
  );
}

/** How the session on this device stands. */
function Session({ allowance, onRestart }: { allowance: Allowance; onRestart: () => void }) {
  const limit = allowance.limitMinutes;
  if (limit === null) return null;
  const used = Math.min(limit, Math.floor(allowance.usedMs / 60_000));
  return (
    <View style={styles.session}>
      <Txt weight="label" role="status">
        {isUp(allowance) ? (
          <Trans>Time is up for this session.</Trans>
        ) : (
          <Trans>
            Used in this session: {used} of{" "}
            <Plural value={limit} one="# minute" other="# minutes" />
          </Trans>
        )}
      </Txt>
      <Button
        look="outline"
        label={<Trans>Start a new session</Trans>}
        icon={(color) => <Icon name="replay" color={color} />}
        onPress={onRestart}
      />
    </View>
  );
}

export default function ViewingTime() {
  const { t } = useLingui();
  const backend = useBackend();
  const { account } = useAccount();
  const { managed, scopeOf, loaded } = useChildren();
  const scope = scopeOf(managed);
  // A child device has no household of its own to name: it only ever sets its own limit.
  const householdId = account.status === "member" ? (account.member.householdId ?? "") : "";
  const router = useRouter();
  const back = useBack("/settings");
  const [allowance, setAllowance] = useState<Allowance | null>(null);
  const [choice, setChoice] = useState<number | null>(null);
  const [done, setDone] = useState<"saved" | "restarted" | null>(null);
  const [unreachable, setUnreachable] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!loaded) return;
      void backend.settings
        .viewing(householdId, scope)
        .then((current) => {
          setAllowance(current);
          setChoice(current.limitMinutes);
          setDone(null);
        })
        .catch(() => setUnreachable(true));
    }, [backend, householdId, scope, loaded]),
  );

  if (!allowance)
    return unreachable ? <Unreachable onRetry={() => setUnreachable(false)} /> : <Loading />;
  const changed = choice !== allowance.limitMinutes;

  const apply = async (minutes: number | null, said: "saved" | "restarted") => {
    setAllowance(await backend.settings.startViewing(householdId, minutes, scope));
    setChoice(minutes);
    setDone(said);
  };

  return (
    <Page
      title={<Trans>Viewing time</Trans>}
      onBack={back}
      footer={
        <>
          {done && (
            <View style={styles.done}>
              <Tick key={done} />
              <Txt role="status" weight="label" style={styles.centred}>
                {done === "saved" ? (
                  <Trans>Saved. A new session starts now.</Trans>
                ) : (
                  <Trans>A new session starts now.</Trans>
                )}
              </Txt>
            </View>
          )}
          <Button
            label={<Trans>Save</Trans>}
            disabled={!changed}
            onPress={() => apply(choice, "saved")}
          />
          {backend.capabilities.childMode && (
            <Button
              look="mint"
              label={<Trans>Enter child mode</Trans>}
              icon={(color) => <Icon name="play" color={color} />}
              onPress={() => router.replace("/albums")}
            />
          )}
        </>
      }
    >
      <Image source={art("viewing-time")} style={styles.picture} contentFit="contain" alt="" />
      <ChildSwitcher />
      <View>
        <Txt size="screenHeading" weight="heading" role="heading">
          <Trans>Set a session limit</Trans>
        </Txt>
        <Txt>
          {scope ? (
            <Trans>
              Choose how long this child can watch in one session on this device. When it ends, only
              your PIN starts another.
            </Trans>
          ) : (
            <Trans>
              Choose how long your child can watch in one session on this device. When it ends, only
              your PIN starts another.
            </Trans>
          )}
        </Txt>
      </View>
      <View role="radiogroup" aria-label={t`Set a session limit`} style={styles.choices}>
        {limitChoices.map((minutes) => (
          <Choice
            key={minutes ?? "none"}
            minutes={minutes}
            chosen={choice === minutes}
            onPress={() => {
              setChoice(minutes);
              setDone(null);
            }}
          />
        ))}
      </View>
      <Session allowance={allowance} onRestart={() => apply(allowance.limitMinutes, "restarted")} />
    </Page>
  );
}

const styles = StyleSheet.create({
  picture: { alignSelf: "center", width: 160, height: 140 },
  choices: { gap: spacing.s },
  choice: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    paddingHorizontal: spacing.l,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182720",
  },
  chosen: { backgroundColor: "#A5F3D366", borderColor: colors.brandPlum },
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
  session: {
    gap: spacing.s,
    padding: spacing.l,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  done: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: spacing.s },
  centred: { textAlign: "center" },
});

/**
 * "Unlock everything", the one purchase (store build). It lives behind the adult
 * gate: the route is in the settings group, so it needs the PIN, and it is only
 * reached from a grown-up's screens (a limit being hit, the child-device notice,
 * or Settings), on a parent's phone or on a paired child's device. A child never
 * sees it, and nothing here connects to Google Play until a grown-up is on it.
 */
import { Plural, Trans } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "../components/Button.tsx";
import { Icon } from "../components/Icon.tsx";
import { Illustrated } from "../components/Illustrated.tsx";
import { Page } from "../components/Page.tsx";
import { Problem } from "../components/Status.tsx";
import { Txt } from "../components/Txt.tsx";
import { useBack } from "../media/useLoad.ts";
import { billing, type PriceResult } from "./billing.ts";
import { isUnlocked, useEntitlement } from "./entitlement.ts";
import { freeLimits, type LimitKind, limitKinds } from "./limits.ts";

function Why({ kind }: { kind: LimitKind }) {
  const videos = freeLimits.videos;
  switch (kind) {
    case "videos":
      return (
        <Trans>
          The free version holds {videos} videos at a time. Delete one to free its place, or unlock
          everything.
        </Trans>
      );
    case "albums":
      return (
        <Trans>
          The free version has one album of your own. Unlock everything to make as many as you like.
        </Trans>
      );
    case "children":
      return (
        <Trans>
          The free version has one child profile. Unlock everything to add more children.
        </Trans>
      );
    case "devices":
      return (
        <Trans>
          The free version plays on one child device. Remove it to pair another, or unlock
          everything.
        </Trans>
      );
  }
}

const Benefit = ({ children }: { children: React.ReactNode }) => (
  <View style={styles.benefit}>
    <Icon name="check" color={colors.brandPlum} />
    <Txt style={styles.grow}>{children}</Txt>
  </View>
);

export default function UnlockEverything() {
  const back = useBack("/settings");
  const { why } = useLocalSearchParams<{ why?: string }>();
  const kind = limitKinds.find((entry) => entry === why) ?? null;
  const state = useEntitlement();
  const { purchased, pending, revoked } = state;
  const unlocked = isUnlocked(state);
  const [price, setPrice] = useState<PriceResult | "looking">("looking");
  const [busy, setBusy] = useState<"buying" | "restoring" | null>(null);
  const [note, setNote] = useState<
    "cancelled" | "failed" | "nothing" | "unavailable" | "no-product" | null
  >(null);

  const look = useCallback(async () => {
    setPrice("looking");
    setPrice(await billing.price());
  }, []);

  // Only now, with a grown-up on this screen, does the app talk to Google Play.
  useEffect(() => {
    if (!unlocked) void look();
  }, [look, unlocked]);

  const buy = async () => {
    setBusy("buying");
    setNote(null);
    const result = await billing.buy();
    setBusy(null);
    if (result === "bought" || result === "pending" || result === "already-owned") return;
    setNote(result);
  };

  const restore = async () => {
    setBusy("restoring");
    setNote(null);
    const result = await billing.restore();
    setBusy(null);
    if (result !== "restored") setNote(result === "nothing" ? "nothing" : "unavailable");
  };

  if (unlocked) {
    return (
      <Page title={<Trans>Unlock everything</Trans>} onBack={back}>
        <Illustrated
          picture="mascot-elephant-happy"
          title={<Trans>Everything is unlocked</Trans>}
          detail={
            // Bought on this phone, or on another grown-up's: the household has it either way.
            purchased ? (
              <Trans>
                Thank you. There are no limits on videos, albums, children or devices now, for your
                whole household.
              </Trans>
            ) : (
              <Trans>
                Another grown-up in your household unlocked everything, so there are no limits on
                videos, albums, children or devices here either.
              </Trans>
            )
          }
        />
        <Button label={<Trans>Done</Trans>} onPress={back} />
      </Page>
    );
  }

  return (
    <Page
      title={<Trans>Unlock everything</Trans>}
      onBack={back}
      footer={
        <>
          {note === "cancelled" && (
            <Txt size="supporting" style={styles.centred}>
              <Trans>Nothing was bought.</Trans>
            </Txt>
          )}
          {note === "failed" && (
            <Problem>
              <Trans>
                The purchase didn't go through, and you weren't charged. Please try again.
              </Trans>
            </Problem>
          )}
          {note === "nothing" && (
            <Problem>
              <Trans>We couldn't find a purchase on this Google account.</Trans>
            </Problem>
          )}
          {(note === "unavailable" || (price !== "looking" && price.status === "unavailable")) && (
            <Problem>
              <Trans>
                Google Play isn't available right now. Check your connection, or try on a device
                with Google Play.
              </Trans>
            </Problem>
          )}
          {(note === "no-product" || (price !== "looking" && price.status === "no-product")) && (
            <Problem>
              <Trans>
                The unlock isn't available from Google Play yet. Please try again later.
              </Trans>
            </Problem>
          )}
          <Button
            label={
              price !== "looking" && price.status === "ok" ? (
                <Trans>Unlock everything for {price.price}</Trans>
              ) : (
                <Trans>Unlock everything</Trans>
              )
            }
            icon={(color) => <Icon name="lockKeyhole" color={color} />}
            busy={busy === "buying"}
            disabled={price === "looking" || price.status !== "ok" || busy !== null}
            onPress={buy}
          />
          <Button
            look="outline"
            label={<Trans>I already paid</Trans>}
            busy={busy === "restoring"}
            disabled={busy !== null}
            onPress={restore}
          />
          <Button look="quiet" label={<Trans>Not now</Trans>} onPress={back} />
        </>
      }
    >
      <Illustrated
        picture="mascot-elephant-happy"
        title={<Trans>One payment, for the whole family</Trans>}
        detail={
          kind ? (
            <Why kind={kind} />
          ) : (
            <Trans>
              LittleLoop is free for one child, one album and a few videos, with no ads and no
              expiry. Pay once to remove those limits.
            </Trans>
          )
        }
      />

      {pending && (
        <Problem>
          <Trans>
            Your purchase is waiting for payment. It unlocks as soon as Google Play confirms it.
          </Trans>
        </Problem>
      )}
      {revoked && (
        <Txt size="supporting" style={styles.centred}>
          <Trans>
            Your earlier purchase was taken back. Nothing you added was removed, but the free limits
            apply to new things.
          </Trans>
        </Txt>
      )}

      <View style={styles.card}>
        <Benefit>
          <Plural
            value={freeLimits.videos}
            one="Free: # video at a time"
            other="Free: # videos at a time"
          />
        </Benefit>
        <Benefit>
          <Trans>As many videos, albums and children as you like</Trans>
        </Benefit>
        <Benefit>
          <Trans>Every child device you pair, on shared and paired devices alike</Trans>
        </Benefit>
        <Benefit>
          <Trans>No ads, no subscription, no account. If you change phones, restore it here.</Trans>
        </Benefit>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
  grow: { flex: 1 },
  card: {
    gap: spacing.s,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  benefit: { flexDirection: "row", alignItems: "center", gap: spacing.s },
});

/**
 * Store build, for grown-ups only: says how much of the library the child's
 * device plays while the household is not unlocked, with the way to unlock it.
 * It is placed on screens behind the PIN; child mode never renders it.
 */
import { Trans } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../account/AccountProvider.tsx";
import { useBackend } from "../backend/BackendProvider.tsx";
import { Button } from "../components/Button.tsx";
import { Txt } from "../components/Txt.tsx";
import { useLoad } from "../media/useLoad.ts";
import { isUnlocked, useEntitlement } from "./entitlement.ts";
import { freeAlbums } from "./freeFeed.ts";
import { freeLimits, starterAlbumKeys } from "./limits.ts";

function Count() {
  const router = useRouter();
  const { library } = useBackend();
  const { account } = useAccount();
  const { data } = useLoad(async () => {
    // What would play if unlocked, and the albums that have something in them.
    let total: number;
    let made: ReadonlyArray<string>;
    let filled: ReadonlyArray<string>;
    if (account.status === "member") {
      const householdId = account.member.householdId ?? "";
      const albums = await library.albums(householdId);
      total = (await library.videos(householdId)).filter(
        (video) => video.status === "published",
      ).length;
      made = albums.map((album) => album.key);
      filled = albums.filter((album) => album.publishedCount > 0).map((album) => album.key);
    } else {
      // A paired child's device has only what a child may ask for.
      const whole = await library.childFeed(null);
      total = whole.allVideos.length;
      filled = whole.albums.map((album) => album.key);
      made = whole.albumKeys ?? filled;
    }
    const playing = freeAlbums(made);
    return {
      total,
      albumsLeftOut: filled.some(
        (key) => !starterAlbumKeys.includes(key) && !playing.includes(key),
      ),
    };
  });

  if (!data || (data.total <= freeLimits.videos && !data.albumsLeftOut)) return null;
  const { total } = data;
  const shown = Math.min(total, freeLimits.videos);

  return (
    <View style={styles.notice}>
      <Txt weight="label">
        {total > shown ? (
          <Trans>
            Showing {shown} of {total} videos on the child's device. Unlock to show them all.
          </Trans>
        ) : (
          <Trans>Only your first album shows on the child's device. Unlock to show them all.</Trans>
        )}
      </Txt>
      <Button
        look="outline"
        label={<Trans>Unlock everything</Trans>}
        onPress={() => router.push("/unlock-everything")}
      />
    </View>
  );
}

export function FreeNotice() {
  const unlocked = isUnlocked(useEntitlement());
  const { status } = useAccount().account;
  if (unlocked || (status !== "member" && status !== "paired")) return null;
  return <Count />;
}

const styles = StyleSheet.create({
  notice: {
    gap: spacing.s,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
});

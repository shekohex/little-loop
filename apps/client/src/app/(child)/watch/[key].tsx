/** The feed of one album, or of everything: `/watch/all-videos`. */
import { Trans, useLingui } from "@lingui/react/macro";
import { colors, spacing } from "@littleloop/ui-tokens";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useChildFeed } from "../../../child/useChildFeed.ts";
import { allVideos } from "../../../components/AlbumCard.tsx";
import { Button } from "../../../components/Button.tsx";
import { ChildNotice } from "../../../components/ChildNotice.tsx";
import { RoundButton } from "../../../components/RoundButton.tsx";
import { Feed } from "../../../feed/Feed.tsx";
import { useLocale } from "../../../locale/LocaleProvider.tsx";
import { Sprite } from "../../../sprites/Sprite.tsx";

export default function Watch() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { feed, failed, online, refresh } = useChildFeed();
  const { t } = useLingui();
  const { isRtl } = useLocale();
  const router = useRouter();

  if (feed) {
    const videos =
      key === allVideos ? feed.allVideos : feed.albums.find((album) => album.key === key)?.videos;
    // Nothing published here (any more): back to the choices.
    if (!videos?.length) return <Redirect href="/albums" />;
    return <Feed key={key} videos={videos} onUnavailable={refresh} />;
  }

  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.top}>
        <RoundButton
          icon={isRtl ? "chevronRight" : "chevronLeft"}
          label={t`Back to albums`}
          onPress={() => router.dismissTo("/albums")}
        />
      </View>
      {failed || !online ? (
        <ChildNotice
          picture={online ? "generic-error" : "offline"}
          title={online ? <Trans>Can't open the videos</Trans> : <Trans>No connection</Trans>}
          detail={<Trans>Ask a grown-up to check the internet.</Trans>}
        >
          <Button label={<Trans>Try again</Trans>} onPress={refresh} />
        </ChildNotice>
      ) : (
        <View style={styles.waiting}>
          <Sprite slot="loading" size={160} label={t`Loading`} />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surfaceCream },
  top: { flexDirection: "row", padding: spacing.l },
  waiting: { flex: 1, alignItems: "center", justifyContent: "center" },
});

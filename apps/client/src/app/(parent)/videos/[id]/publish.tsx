import { Trans, useLingui } from "@lingui/react/macro";
import type { AlbumSummary, ContentLanguage, Video } from "@littleloop/shared";
import { contentLanguages } from "@littleloop/shared/library";
import { spacing } from "@littleloop/ui-tokens";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useMember } from "../../../../account/Guard.tsx";
import { useBackend } from "../../../../backend/BackendProvider.tsx";
import { AlbumChecklist } from "../../../../components/AlbumChecklist.tsx";
import { Button } from "../../../../components/Button.tsx";
import { Icon } from "../../../../components/Icon.tsx";
import { Illustrated } from "../../../../components/Illustrated.tsx";
import { Page } from "../../../../components/Page.tsx";
import { Player } from "../../../../components/Player.tsx";
import { Select } from "../../../../components/Select.tsx";
import { Loading, Problem, Unreachable } from "../../../../components/Status.tsx";
import { StatusChip } from "../../../../components/StatusChip.tsx";
import { Txt } from "../../../../components/Txt.tsx";
import { hasMedia } from "../../../../components/VideoThumb.tsx";
import { useLanguageName } from "../../../../components/words.ts";
import { useLocale } from "../../../../locale/LocaleProvider.tsx";
import { videoTitle } from "../../../../media/format.ts";
import { useBack, useLoad } from "../../../../media/useLoad.ts";
import { Celebration } from "../../../../motion/Celebration.tsx";

function Choose({
  householdId,
  video,
  albums,
}: {
  householdId: string;
  video: Video;
  albums: ReadonlyArray<AlbumSummary>;
}) {
  const backend = useBackend();
  const router = useRouter();
  const back = useBack("/library");
  const { t } = useLingui();
  const { locale } = useLocale();
  const languageName = useLanguageName();
  const [albumKeys, setAlbumKeys] = useState([...video.albumKeys]);
  const [language, setLanguage] = useState<ContentLanguage>(video.contentLanguage);
  const [state, setState] = useState<"choosing" | "publishing" | "published" | "failed">(
    "choosing",
  );

  const publish = async () => {
    setState("publishing");
    try {
      await backend.library.publish(householdId, video.id, {
        albumKeys,
        contentLanguage: language,
      });
      setState("published");
    } catch {
      setState("failed");
    }
  };

  if (state === "published") {
    return (
      <Page title={<Trans>Publish settings</Trans>}>
        <Illustrated
          art={<Celebration />}
          title={<Trans>Published!</Trans>}
          detail={<Trans>Your child can now watch it in child mode.</Trans>}
        >
          <Button
            label={<Trans>Back to library</Trans>}
            onPress={() => router.replace("/library")}
          />
        </Illustrated>
      </Page>
    );
  }

  return (
    <Page
      title={<Trans>Publish settings</Trans>}
      onBack={back}
      footer={
        <>
          {state === "failed" && (
            <Problem>
              <Trans>We couldn't publish the video. Try again.</Trans>
            </Problem>
          )}
          <Button
            label={<Trans>Publish video</Trans>}
            icon={(color) => <Icon name="upload" color={color} />}
            busy={state === "publishing"}
            onPress={publish}
          />
        </>
      }
    >
      <Player video={video} />
      <View style={styles.group}>
        <Txt size="screenHeading" weight="heading" role="heading">
          {videoTitle(video, locale)}
        </Txt>
        <StatusChip status={video.status} />
      </View>
      <View style={styles.group}>
        <Txt weight="label">
          <Trans>Select albums</Trans>
        </Txt>
        <AlbumChecklist albums={albums} chosen={albumKeys} onChange={setAlbumKeys} />
        <Txt size="supporting">
          <Trans>Every published video also appears in All Videos.</Trans>
        </Txt>
      </View>
      <View style={styles.group}>
        <Txt weight="label">
          <Trans>Content language</Trans>
        </Txt>
        <Select
          label={t`Content language`}
          icon="globe"
          value={language}
          onChange={setLanguage}
          options={contentLanguages.map((value) => ({ value, label: languageName(value) }))}
        />
        <Txt size="supporting">
          <Trans>Check that this is the language spoken in the video.</Trans>
        </Txt>
      </View>
    </Page>
  );
}

/** Screens 20 and 28: look at it once more, then let the child have it. */
export default function PublishSettings() {
  const backend = useBackend();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household } = useMember();
  const householdId = household?.id ?? "";
  const router = useRouter();
  const { data, error, reload } = useLoad(() =>
    Promise.all([backend.library.video(householdId, id), backend.library.albums(householdId)]),
  );

  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  const [video, albums] = data;
  if (!hasMedia(video)) {
    return (
      <Page onBack={() => router.replace("/library")}>
        <Illustrated
          picture="video-unavailable"
          title={<Trans>This video isn't ready yet</Trans>}
        />
      </Page>
    );
  }
  return <Choose householdId={householdId} video={video} albums={albums} />;
}

const styles = StyleSheet.create({
  group: { gap: spacing.s },
});

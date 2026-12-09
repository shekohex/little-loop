import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type { AlbumSummary, ContentLanguage, Video, VideoStatus } from "@littleloop/shared";
import { contentLanguages, videoStatuses } from "@littleloop/shared/library";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useMember } from "../../account/Guard.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { Button } from "../../components/Button.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Illustrated } from "../../components/Illustrated.tsx";
import { LanSyncNote } from "../../components/LanSyncNote.tsx";
import { ParentTabs } from "../../components/ParentTabs.tsx";
import { Screen } from "../../components/Screen.tsx";
import { Select } from "../../components/Select.tsx";
import { Loading, Unreachable } from "../../components/Status.tsx";
import { StatusChip } from "../../components/StatusChip.tsx";
import { Txt } from "../../components/Txt.tsx";
import { VideoThumb } from "../../components/VideoThumb.tsx";
import { useLanguageName, useStatusName } from "../../components/words.ts";
import { useLocale } from "../../locale/LocaleProvider.tsx";
import { albumLabel, bytes, date, videoTitle } from "../../media/format.ts";
import { useLoad } from "../../media/useLoad.ts";

type Sort = "newest" | "oldest" | "title" | "largest" | "longest";

const busy = (videos: ReadonlyArray<Video>) =>
  videos.some((video) => video.status === "processing" || video.status === "uploading");

function Row({ video, albums }: { video: Video; albums: ReadonlyArray<AlbumSummary> }) {
  const router = useRouter();
  const { locale } = useLocale();
  const { t } = useLingui();
  const languageName = useLanguageName();
  const title = videoTitle(video, locale);
  const names = video.albumKeys
    .map((key) => albums.find((album) => album.key === key))
    .flatMap((album) => (album ? [albumLabel(album, locale)] : []))
    .join(locale === "ar-EG" ? "، " : ", ");

  return (
    <Pressable
      role="button"
      aria-label={t`Edit ${title}`}
      onPress={() => router.push({ pathname: "/videos/[id]", params: { id: video.id } })}
      style={styles.row}
    >
      <VideoThumb video={video} />
      <View style={styles.about}>
        <Txt weight="heading" numberOfLines={2}>
          {title}
        </Txt>
        <StatusChip status={video.status} />
        <Txt size="supporting">
          {languageName(video.contentLanguage)} · {date(video.createdAt, locale)} ·{" "}
          {bytes(video.storedBytes)}
        </Txt>
        <Txt size="supporting" numberOfLines={1}>
          {names || t`Not in an album`}
        </Txt>
      </View>
      <Icon name="pencil" size={20} />
    </Pressable>
  );
}

/** Screen 10: everything in the household's library, whatever its status. */
export default function Library() {
  const backend = useBackend();
  const { importer } = backend.capabilities;
  const { household } = useMember();
  const householdId = household?.id ?? "";
  const router = useRouter();
  const { t } = useLingui();
  const { locale } = useLocale();
  const statusName = useStatusName();
  const languageName = useLanguageName();
  const params = useLocalSearchParams<{ album?: string }>();
  const [album, setAlbum] = useState(params.album ?? "");
  const [status, setStatus] = useState<VideoStatus | "">("");
  const [language, setLanguage] = useState<ContentLanguage | "">("");
  const [sort, setSort] = useState<Sort>("newest");
  const { data, error, reload } = useLoad(
    () => Promise.all([backend.library.videos(householdId), backend.library.albums(householdId)]),
    ([videos]) => (busy(videos) ? 2000 : null),
  );

  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  const [videos, albums] = data;

  const order: Record<Sort, (a: Video, b: Video) => number> = {
    newest: (a, b) => b.createdAt - a.createdAt,
    oldest: (a, b) => a.createdAt - b.createdAt,
    title: (a, b) => videoTitle(a, locale).localeCompare(videoTitle(b, locale), locale),
    largest: (a, b) => b.storedBytes - a.storedBytes,
    longest: (a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0),
  };
  const shown = videos
    .filter((video) => !album || video.albumKeys.includes(album))
    .filter((video) => !status || video.status === status)
    .filter((video) => !language || video.contentLanguage === language)
    .sort(order[sort]);
  const count = shown.length;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Txt size="screenHeading" weight="heading" role="heading">
          <Trans>Library</Trans>
        </Txt>
        <LanSyncNote />
        <View style={styles.filters}>
          <Select
            compact
            label={t`Album`}
            value={album}
            onChange={setAlbum}
            options={[
              { value: "", label: t`All albums` },
              ...albums.map((item) => ({ value: item.key, label: albumLabel(item, locale) })),
            ]}
          />
          <Select
            compact
            label={t`Status`}
            value={status}
            onChange={setStatus}
            options={[
              { value: "", label: t`Any status` },
              ...videoStatuses.map((value) => ({ value, label: statusName(value) })),
            ]}
          />
          <Select
            compact
            label={t`Video language`}
            value={language}
            onChange={setLanguage}
            options={[
              { value: "", label: t`Any language` },
              ...contentLanguages.map((value) => ({ value, label: languageName(value) })),
            ]}
          />
        </View>
        <View style={styles.summary}>
          <Txt size="supporting" weight="label">
            <Plural value={count} one="# video" other="# videos" />
          </Txt>
          <Select
            compact
            label={t`Sort`}
            value={sort}
            onChange={setSort}
            options={[
              { value: "newest", label: t`Newest` },
              { value: "oldest", label: t`Oldest` },
              { value: "title", label: t`Title` },
              { value: "largest", label: t`Largest` },
              { value: "longest", label: t`Longest` },
            ]}
          />
        </View>

        {videos.length === 0 ? (
          <Illustrated picture="empty-library" title={<Trans>Your library is empty</Trans>} />
        ) : shown.length === 0 ? (
          <Illustrated
            picture="empty-library"
            title={<Trans>Nothing matches these filters</Trans>}
          />
        ) : (
          shown.map((video) => <Row key={video.id} video={video} albums={albums} />)
        )}

        <Button
          label={<Trans>Add a video</Trans>}
          icon={(color) => <Icon name="plus" color={color} />}
          onPress={() => router.push("/add-video")}
        />
        {importer && (
          <Button
            look="quiet"
            label={<Trans>Import status</Trans>}
            icon={(color) => <Icon name="download" color={color} />}
            onPress={() => router.push("/imports")}
          />
        )}
      </ScrollView>
      <ParentTabs current="library" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.l, gap: spacing.m },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: spacing.s },
  summary: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.s,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182714",
    backgroundColor: colors.surfaceCream,
  },
  about: { flex: 1, gap: spacing.xs },
});

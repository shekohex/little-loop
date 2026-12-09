import { Trans, useLingui } from "@lingui/react/macro";
import type { AlbumSummary, ContentLanguage, Video } from "@littleloop/shared";
import { contentLanguages, descriptionMaxLength, titleMaxLength } from "@littleloop/shared/library";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useMember } from "../../../../account/Guard.tsx";
import { useBackend } from "../../../../backend/BackendProvider.tsx";
import { AlbumChecklist } from "../../../../components/AlbumChecklist.tsx";
import { Failed, Processing, Uploading } from "../../../../components/Arriving.tsx";
import { Button } from "../../../../components/Button.tsx";
import { DeleteVideo } from "../../../../components/DeleteVideo.tsx";
import { Field } from "../../../../components/Field.tsx";
import { Icon } from "../../../../components/Icon.tsx";
import { Illustrated } from "../../../../components/Illustrated.tsx";
import { LanSyncNote } from "../../../../components/LanSyncNote.tsx";
import { Page } from "../../../../components/Page.tsx";
import { Player } from "../../../../components/Player.tsx";
import { Select } from "../../../../components/Select.tsx";
import { Loading, Problem, Unreachable } from "../../../../components/Status.tsx";
import { StatusChip } from "../../../../components/StatusChip.tsx";
import { Txt } from "../../../../components/Txt.tsx";
import { useLanguageName } from "../../../../components/words.ts";
import { useLocale } from "../../../../locale/LocaleProvider.tsx";
import { bytes, date, videoTitle } from "../../../../media/format.ts";
import { useBack, useLoad } from "../../../../media/useLoad.ts";
import { Celebration } from "../../../../motion/Celebration.tsx";
import { useToast } from "../../../../motion/Toast.tsx";
import { useTransfer } from "../../../../upload/uploader.ts";

/** Titles, descriptions, language and albums. Saved together, on request. */
function Details({
  householdId,
  video,
  albums,
  onSaved,
}: {
  householdId: string;
  video: Video;
  albums: ReadonlyArray<AlbumSummary>;
  onSaved: (video: Video) => void;
}) {
  const backend = useBackend();
  const { t } = useLingui();
  const toast = useToast();
  const languageName = useLanguageName();
  const [draft, setDraft] = useState(() => ({
    title: video.title,
    description: video.description ?? "",
    titleAr: video.titles["ar-EG"] ?? "",
    titleEn: video.titles.en ?? "",
    descriptionAr: video.descriptions["ar-EG"] ?? "",
    descriptionEn: video.descriptions.en ?? "",
    contentLanguage: video.contentLanguage as ContentLanguage,
    albumKeys: [...video.albumKeys],
  }));
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const set = (patch: Partial<typeof draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setState("idle");
  };

  const save = async () => {
    setState("saving");
    try {
      onSaved(
        await backend.library.updateVideo(householdId, video.id, {
          title: draft.title.trim(),
          description: draft.description.trim() || null,
          titles: { "ar-EG": draft.titleAr, en: draft.titleEn },
          descriptions: { "ar-EG": draft.descriptionAr, en: draft.descriptionEn },
          contentLanguage: draft.contentLanguage,
          albumKeys: draft.albumKeys,
        }),
      );
      setState("saved");
      toast(t`Changes saved`);
    } catch {
      setState("failed");
    }
  };

  return (
    <View style={styles.section}>
      <Txt size="childLabel" weight="heading" role="heading">
        <Trans>Details</Trans>
      </Txt>
      <Field
        label={t`Video name`}
        value={draft.title}
        onChange={(title) => set({ title })}
        maxLength={titleMaxLength}
      />
      <Field
        label={t`Description (optional)`}
        value={draft.description}
        onChange={(description) => set({ description })}
        maxLength={descriptionMaxLength}
        multiline
      />
      <Txt size="supporting">
        <Trans>Optional translations show when the app is used in that language.</Trans>
      </Txt>
      <Field
        label={t`Title (Egyptian Arabic)`}
        language="ar-EG"
        value={draft.titleAr}
        onChange={(titleAr) => set({ titleAr })}
        maxLength={titleMaxLength}
      />
      <Field
        label={t`Description (Egyptian Arabic)`}
        language="ar-EG"
        value={draft.descriptionAr}
        onChange={(descriptionAr) => set({ descriptionAr })}
        maxLength={descriptionMaxLength}
        multiline
      />
      <Field
        label={t`Title (English)`}
        language="en"
        value={draft.titleEn}
        onChange={(titleEn) => set({ titleEn })}
        maxLength={titleMaxLength}
      />
      <Field
        label={t`Description (English)`}
        language="en"
        value={draft.descriptionEn}
        onChange={(descriptionEn) => set({ descriptionEn })}
        maxLength={descriptionMaxLength}
        multiline
      />
      <Txt weight="label">
        <Trans>Video language</Trans>
      </Txt>
      <Select
        label={t`Video language`}
        icon="globe"
        value={draft.contentLanguage}
        onChange={(contentLanguage) => set({ contentLanguage })}
        options={contentLanguages.map((value) => ({ value, label: languageName(value) }))}
      />
      <Txt weight="label">
        <Trans>Albums</Trans>
      </Txt>
      <AlbumChecklist
        albums={albums}
        chosen={draft.albumKeys}
        onChange={(albumKeys) => set({ albumKeys })}
      />
      {state === "failed" && (
        <Problem>
          <Trans>We couldn't save the changes. Try again.</Trans>
        </Problem>
      )}
      <Button
        label={state === "saved" ? <Trans>Saved</Trans> : <Trans>Save changes</Trans>}
        icon={(color) => <Icon name="check" color={color} />}
        busy={state === "saving"}
        disabled={!draft.title.trim()}
        onPress={save}
      />
    </View>
  );
}

/** Who can see it. Hiding and unpublishing keep the video on the server. */
function Visibility({
  householdId,
  video,
  onChanged,
}: {
  householdId: string;
  video: Video;
  onChanged: (video: Video) => void;
}) {
  const backend = useBackend();
  const router = useRouter();
  const [busy, setBusy] = useState<"hide" | "unpublish" | null>(null);
  const [failed, setFailed] = useState(false);

  const change = async (action: "hide" | "unpublish") => {
    setBusy(action);
    setFailed(false);
    try {
      onChanged(await backend.library[action](householdId, video.id));
    } catch {
      setFailed(true);
    }
    setBusy(null);
  };

  return (
    <View style={styles.card}>
      <View style={styles.line}>
        <Txt weight="heading">
          <Trans>Visibility</Trans>
        </Txt>
        <StatusChip status={video.status} />
      </View>
      <Txt size="supporting">
        {video.status === "published" ? (
          <Trans>Your child can watch this video.</Trans>
        ) : video.status === "hidden" ? (
          <Trans>Kept out of your child's videos until you publish it again.</Trans>
        ) : (
          <Trans>Only parents can see this video.</Trans>
        )}
      </Txt>
      {failed && (
        <Problem>
          <Trans>We couldn't save the changes. Try again.</Trans>
        </Problem>
      )}
      {video.status !== "published" && (
        <Button
          label={<Trans>Review and publish</Trans>}
          icon={(color) => <Icon name="upload" color={color} />}
          onPress={() =>
            router.push({ pathname: "/videos/[id]/publish", params: { id: video.id } })
          }
        />
      )}
      {video.status === "published" && (
        <Button
          look="outline"
          label={<Trans>Hide from child</Trans>}
          icon={(color) => <Icon name="eyeOff" color={color} />}
          busy={busy === "hide"}
          onPress={() => change("hide")}
        />
      )}
      {video.status !== "draft" && (
        <Button
          look="quiet"
          label={<Trans>Unpublish (back to draft)</Trans>}
          busy={busy === "unpublish"}
          onPress={() => change("unpublish")}
        />
      )}
    </View>
  );
}

/** One video's page: its preview and everything a parent can change about it. */
export default function VideoPage() {
  const backend = useBackend();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household } = useMember();
  const householdId = household?.id ?? "";
  const router = useRouter();
  const back = useBack("/library");
  const { locale } = useLocale();
  const transfer = useTransfer(id);
  /** It was arriving while this screen watched, so being ready is news. */
  const watched = useRef(false);
  const { data, error, reload, setData } = useLoad(
    () =>
      Promise.all([backend.library.video(householdId, id), backend.library.albums(householdId)]),
    ([video]) => (video.status === "uploading" || video.status === "processing" ? 1500 : null),
  );
  const leave = () => router.replace("/library");

  if (transfer?.state === "refused") {
    return (
      <Refused
        reason={transfer.reason}
        onBack={async () => {
          // Seen: the stand-in for it can go.
          await backend.library.queue?.cancel(id).catch(() => {});
          leave();
        }}
      />
    );
  }
  if (error === "missing") {
    return (
      <Page onBack={back}>
        <Illustrated picture="video-unavailable" title={<Trans>This video is gone</Trans>}>
          <Button label={<Trans>Back to library</Trans>} onPress={leave} />
        </Illustrated>
      </Page>
    );
  }
  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  const [video, albums] = data;
  const changed = (next: Video) => setData([next, albums]);
  const added = date(video.createdAt, locale);
  const size = bytes(video.storedBytes);
  const arriving = video.status === "uploading" || video.status === "processing";
  if (arriving) watched.current = true;

  return (
    <Page title={videoTitle(video, locale)} onBack={back}>
      <LanSyncNote />
      {video.status === "uploading" ? (
        <Uploading householdId={householdId} video={video} onGone={leave} />
      ) : video.status === "processing" ? (
        <Processing />
      ) : video.status === "failed" ? (
        <>
          <Failed video={video} />
          <Button
            label={<Trans>Choose another file</Trans>}
            icon={(color) => <Icon name="film" color={color} />}
            onPress={() => router.replace("/add-video")}
          />
        </>
      ) : (
        <>
          {watched.current && video.status === "draft" && <Celebration size={150} />}
          <Player key={video.thumbnailVersion} video={video} />
          <Txt size="supporting" style={styles.centred}>
            {backend.capabilities.deviceLibrary ? (
              <Trans>
                Added {added} · {size} on this device
              </Trans>
            ) : backend.capabilities.lanRemote ? (
              <Trans>
                Added {added} · {size} on your child's device
              </Trans>
            ) : (
              <Trans>
                Added {added} · {size} on the server
              </Trans>
            )}
          </Txt>
          <Button
            look="outline"
            label={<Trans>Change thumbnail</Trans>}
            icon={(color) => <Icon name="image" color={color} />}
            onPress={() =>
              router.push({ pathname: "/videos/[id]/thumbnail", params: { id: video.id } })
            }
          />
          <Visibility householdId={householdId} video={video} onChanged={changed} />
          <Details
            key={video.id}
            householdId={householdId}
            video={video}
            albums={albums}
            onSaved={changed}
          />
        </>
      )}
      {video.status !== "uploading" && (
        <DeleteVideo
          householdId={householdId}
          videoId={video.id}
          failed={video.status === "failed"}
          onDeleted={leave}
        />
      )}
    </Page>
  );
}

/** Refused while it was still arriving, so there is nothing on the server. */
function Refused({ reason, onBack }: { reason: string | null; onBack: () => void }) {
  const video = { failure: (reason ?? "internal") as Video["failure"] } as Video;
  return (
    <Page onBack={onBack}>
      <Failed video={video} />
      <Button label={<Trans>Back to library</Trans>} onPress={onBack} />
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.s },
  card: {
    gap: spacing.s,
    padding: spacing.l,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  centred: { textAlign: "center" },
});

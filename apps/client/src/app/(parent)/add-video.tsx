import { Trans, useLingui } from "@lingui/react/macro";
import type { ContentLanguage } from "@littleloop/shared";
import {
  contentLanguages,
  isVideoFileName,
  maxUploadBytes,
  titleMaxLength,
} from "@littleloop/shared/library";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useMember } from "../../account/Guard.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { ApiError } from "../../backend/errors.ts";
import { AlbumChecklist } from "../../components/AlbumChecklist.tsx";
import { Button } from "../../components/Button.tsx";
import { Field } from "../../components/Field.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Page } from "../../components/Page.tsx";
import { Select } from "../../components/Select.tsx";
import { Problem } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { useFailureText, useLanguageName, useRoomText } from "../../components/words.ts";
import { useLocale } from "../../locale/LocaleProvider.tsx";
import { bytes, duration } from "../../media/format.ts";
import { useBack, useLoad } from "../../media/useLoad.ts";
import { type Inspection, inspect } from "../../upload/inspect";
import { type PickedFile, pickVideo } from "../../upload/source";
import { startUpload } from "../../upload/uploader.ts";

interface Chosen {
  readonly file: PickedFile;
  readonly inspection: Inspection | null;
}

/** What can already be seen to be wrong, before anything is sent. */
const refusal = ({ file, inspection }: Chosen) => {
  if (!isVideoFileName(file.name)) return "unsupported-format";
  if (file.size > maxUploadBytes) return "too-large";
  if (file.size === 0) return "damaged";
  return inspection && !inspection.ok ? inspection.failure : null;
};

/** Screen 19. The video arrives as a private draft. */
export default function AddVideo() {
  const backend = useBackend();
  const { household } = useMember();
  const householdId = household?.id ?? "";
  const router = useRouter();
  const back = useBack("/parent");
  const { t } = useLingui();
  const { locale } = useLocale();
  const languageName = useLanguageName();
  const failureText = useFailureText();
  const roomText = useRoomText();
  const albums = useLoad(() => backend.library.albums(householdId));
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [title, setTitle] = useState("");
  const [albumKeys, setAlbumKeys] = useState<string[]>([]);
  const [language, setLanguage] = useState<ContentLanguage>(locale);
  const [busy, setBusy] = useState<"looking" | "starting" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const choose = async () => {
    setProblem(null);
    const file = await pickVideo();
    if (!file) return;
    setBusy("looking");
    setChosen({ file, inspection: await inspect(file).catch(() => null) });
    setTitle(file.name.replace(/\.[^.]*$/, "").slice(0, titleMaxLength));
    setBusy(null);
  };

  const refused = chosen ? refusal(chosen) : null;
  const about = chosen?.inspection?.ok ? chosen.inspection : null;

  const save = async () => {
    if (!chosen) return;
    setBusy("starting");
    setProblem(null);
    try {
      const id = await startUpload(backend, householdId, chosen.file, {
        title: title.trim(),
        contentLanguage: language,
        albumKeys,
      });
      router.replace({ pathname: "/videos/[id]", params: { id } });
    } catch (error) {
      setBusy(null);
      setProblem(
        error instanceof ApiError && error.refusal.reason
          ? (roomText(error.refusal.reason) ?? failureText(error.refusal.reason))
          : t`We couldn't reach the server. Check your connection and try again.`,
      );
    }
  };

  return (
    <Page
      title={<Trans>Add a video</Trans>}
      onBack={back}
      footer={
        <>
          {problem && <Problem>{problem}</Problem>}
          <Button
            label={<Trans>Save as draft</Trans>}
            icon={(color) => <Icon name="upload" color={color} />}
            busy={busy === "starting"}
            disabled={!chosen || refused !== null || busy !== null}
            onPress={save}
          />
        </>
      }
    >
      <View style={styles.group}>
        <Txt weight="label">
          <Trans>Choose a video</Trans>
        </Txt>
        <Pressable
          role="button"
          aria-label={t`Choose a video`}
          onPress={choose}
          style={styles.pick}
        >
          <Icon name="film" />
          <View style={styles.grow}>
            <Txt weight="label" numberOfLines={1}>
              {chosen ? chosen.file.name : <Trans>From this device</Trans>}
            </Txt>
            {chosen && (
              <Txt size="supporting">
                {bytes(chosen.file.size)}
                {about ? ` · ${duration(about.durationMs)} · ${about.width}×${about.height}` : ""}
              </Txt>
            )}
          </View>
          <Icon name="chevronRight" />
        </Pressable>
        {busy === "looking" && (
          <Txt size="supporting">
            <Trans>Checking the file…</Trans>
          </Txt>
        )}
        {refused && <Problem>{failureText(refused)}</Problem>}
        {backend.capabilities.importer && (
          <Button
            look="quiet"
            label={<Trans>Or import from a link</Trans>}
            icon={(color) => <Icon name="link" color={color} />}
            onPress={() => router.push("/import-link")}
          />
        )}
      </View>

      <Field label={t`Video name`} value={title} onChange={setTitle} maxLength={titleMaxLength} />

      <View style={styles.group}>
        <Txt weight="label">
          <Trans>Albums</Trans>
        </Txt>
        <AlbumChecklist albums={albums.data ?? []} chosen={albumKeys} onChange={setAlbumKeys} />
      </View>

      <View style={styles.group}>
        <Txt weight="label">
          <Trans>Video language</Trans>
        </Txt>
        <Select
          label={t`Video language`}
          icon="globe"
          value={language}
          onChange={setLanguage}
          options={contentLanguages.map((value) => ({ value, label: languageName(value) }))}
        />
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.s },
  grow: { flex: 1 },
  pick: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderWidth: 1.5,
    borderColor: "#22182740",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceCream,
  },
});

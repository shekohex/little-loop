import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type { ContentLanguage } from "@littleloop/shared";
import {
  contentLanguages,
  isVideoFileName,
  maxUploadBytes,
  titleMaxLength,
} from "@littleloop/shared/library";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useMember } from "../../account/Guard.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { ApiError } from "../../backend/errors.ts";
import { AlbumChecklist } from "../../components/AlbumChecklist.tsx";
import { Button } from "../../components/Button.tsx";
import { Field } from "../../components/Field.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Page } from "../../components/Page.tsx";
import { PickerTip } from "../../components/PickerTip.tsx";
import { Select } from "../../components/Select.tsx";
import { Problem } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { canDropFiles, useDroppedFiles } from "../../components/useDroppedFiles";
import { useFailureText, useLanguageName, useRoomText } from "../../components/words.ts";
import { isUnlocked, useEntitlement } from "../../entitlement/entitlement.ts";
import { videoRoom } from "../../entitlement/freeTier";
import { freeLimits } from "../../entitlement/limits.ts";
import { ImportLinkButton } from "../../importing/ImportEntry.tsx";
import { useLocale } from "../../locale/LocaleProvider.tsx";
import { bytes, duration } from "../../media/format.ts";
import { useBack, useLoad } from "../../media/useLoad.ts";
import { addBatch, useBatch } from "../../upload/batch.ts";
import { alreadyThere, fingerprintOf } from "../../upload/fingerprint.ts";
import { type Inspection, inspect } from "../../upload/inspect";
import { claimSharedFiles, copySharedFiles } from "../../upload/sharedFile";
import {
  discardCopy,
  type PickedFile,
  photoPickerAvailable,
  pickVideos,
  pickVideosFromPhotos,
} from "../../upload/source";
import { startUpload } from "../../upload/uploader.ts";

interface Chosen {
  readonly file: PickedFile;
  readonly inspection: Inspection | null;
}

const sameFile = (a: PickedFile, b: PickedFile) => a.name === b.name && a.size === b.size;

/** Chosen rows shown before "Show all". */
const shownAtFirst = 4;

/** What can already be seen to be wrong, before anything is sent. */
const refusal = ({ file, inspection }: Chosen) => {
  if (!isVideoFileName(file.name)) return "unsupported-format";
  if (file.size > maxUploadBytes) return "too-large";
  if (file.size === 0) return "damaged";
  return inspection && !inspection.ok ? inspection.failure : null;
};

function ChosenDetails({
  chosen,
  about,
}: {
  chosen: Chosen;
  about: Extract<Inspection, { ok: true }> | null;
}) {
  return (
    <Txt size="supporting">
      {bytes(chosen.file.size)}
      {about ? ` · ${duration(about.durationMs)} · ${about.width}×${about.height}` : ""}
    </Txt>
  );
}

/** Several at once: what was chosen, with a way to take one out. */
function ChosenList({
  files,
  onRemove,
}: {
  files: ReadonlyArray<PickedFile>;
  onRemove: (file: PickedFile) => void;
}) {
  const { t } = useLingui();
  const failureText = useFailureText();
  const [all, setAll] = useState(false);
  const total = files.length;
  const size = bytes(files.reduce((sum, file) => sum + file.size, 0));
  const shown = all ? files : files.slice(0, shownAtFirst);
  return (
    <View style={styles.list}>
      <Txt weight="heading">
        <Plural value={total} one="# video chosen" other="# videos chosen" /> · {size}
      </Txt>
      {shown.map((file) => {
        const { name } = file;
        const wrong = refusal({ file, inspection: null });
        return (
          <View key={`${name}:${file.size}`} style={styles.item}>
            <Icon name={wrong ? "alert" : "film"} />
            <View style={styles.grow}>
              <Txt weight="label" numberOfLines={1}>
                {name}
              </Txt>
              <Txt size="supporting">{wrong ? failureText(wrong) : bytes(file.size)}</Txt>
            </View>
            <Pressable
              role="button"
              aria-label={t`Remove ${name}`}
              onPress={() => onRemove(file)}
              style={styles.remove}
            >
              <Icon name="close" />
            </Pressable>
          </View>
        );
      })}
      {!all && total > shownAtFirst && (
        <Button look="quiet" label={<Trans>Show all {total}</Trans>} onPress={() => setAll(true)} />
      )}
    </View>
  );
}

/** Whether a child sees them at once, or a grown-up looks first. */
function PublishChoice({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (publish: boolean) => void;
}) {
  const { t } = useLingui();
  const choices = [
    {
      publish: false,
      label: t`Keep as drafts`,
      detail: t`Only parents see them until you publish each one.`,
    },
    {
      publish: true,
      label: t`Publish now`,
      detail: t`Your child can watch each one as soon as it's ready.`,
    },
  ];
  return (
    <View role="radiogroup" aria-label={t`Who can watch them`} style={styles.group}>
      <Txt weight="label">
        <Trans>Who can watch them</Trans>
      </Txt>
      {choices.map((choice) => {
        const chosen = choice.publish === value;
        return (
          <Pressable
            key={String(choice.publish)}
            role="radio"
            aria-checked={chosen}
            onPress={() => onChange(choice.publish)}
            style={[styles.choice, chosen && styles.picked]}
          >
            <View style={styles.dot}>{chosen && <View style={styles.dotOn} />}</View>
            <View style={styles.grow}>
              <Txt weight="label">{choice.label}</Txt>
              <Txt size="supporting">{choice.detail}</Txt>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Screen 19. One video arrives as a private draft; several are given albums and a
 * language together, and go through the queue (`/adding`).
 */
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
  const [files, setFiles] = useState<ReadonlyArray<PickedFile>>([]);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [title, setTitle] = useState("");
  const [albumKeys, setAlbumKeys] = useState<string[]>([]);
  const [language, setLanguage] = useState<ContentLanguage>(locale);
  const [publish, setPublish] = useState(false);
  const [busy, setBusy] = useState<"picking" | "looking" | "starting" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** The file that was not added because the library has it. */
  const [held, setHeld] = useState<PickedFile | null>(null);
  const [room, setRoom] = useState(Number.POSITIVE_INFINITY);
  const unlocked = isUnlocked(useEntitlement());
  const queued = useBatch().items.filter(
    (item) =>
      item.householdId === householdId && (item.state === "waiting" || item.state === "starting"),
  ).length;
  /** What is chosen now, for a picker that answers later. */
  const current = useRef(files);

  const several = files.length > 1;
  const single = files.length === 1 ? files[0] : undefined;
  const chosen: Chosen | null = single ? { file: single, inspection } : null;

  const choose = useCallback((next: ReadonlyArray<PickedFile>) => {
    current.current = next;
    setFiles(next);
    setInspection(null);
    setProblem(null);
  }, []);

  /** More videos add to a list of several; one on its own is replaced. */
  const use = useCallback(
    async (picked: ReadonlyArray<PickedFile>) => {
      if (picked.length === 0) return;
      const before = current.current;
      const next = before.length > 1 ? [...before] : [];
      for (const file of picked) {
        if (next.some((other) => sameFile(other, file))) discardCopy(file);
        else next.push(file);
      }
      if (before.length === 1) for (const file of before) discardCopy(file);
      choose(next);
      const [only] = next;
      if (next.length !== 1 || !only) return;
      setTitle(only.name.replace(/\.[^.]*$/, "").slice(0, titleMaxLength));
      setBusy("looking");
      const looked = await inspect(only).catch(() => null);
      if (current.current === next) setInspection(looked);
      setBusy(null);
    },
    [choose],
  );

  const pick = async (from: () => Promise<PickedFile[]>) => {
    setProblem(null);
    // The system copies what was picked before it answers, which takes a moment.
    setBusy("picking");
    try {
      const picked = await from();
      setBusy(null);
      await use(picked);
    } catch {
      setBusy(null);
      setProblem(t`We couldn't add the video. Check the free space on this device and try again.`);
    }
  };

  const dropping = useDroppedFiles((dropped) => void use(dropped));

  // Videos shared from another app are copied in now that the PIN has been entered.
  useEffect(() => {
    const taken = copySharedFiles();
    if (!taken) return;
    let gone = false;
    setBusy("picking");
    void taken.then((shared) => {
      // A screen that has been replaced leaves them for the one that replaced it.
      if (gone || !claimSharedFiles(taken)) return;
      setBusy(null);
      void use(shared.files);
      // After `use`, which clears what was said before.
      if (shared.problem === "storage") {
        setProblem(
          t`We couldn't add the video. Check the free space on this device and try again.`,
        );
      } else if (shared.problem && shared.files.length === 0) {
        setProblem(t`We couldn't read that video`);
      }
    });
    return () => {
      gone = true;
    };
  }, [use, t]);

  // One that can already be seen to fail takes no room.
  const usable = files.filter((file) => !refusal({ file, inspection: null })).length;

  // How many of these the free tier has room for, said before they are sent.
  useEffect(() => {
    if (!several || unlocked) return;
    let gone = false;
    void videoRoom(backend, householdId, usable + queued).then((free) => {
      if (!gone) setRoom(Math.max(free - queued, 0));
    });
    return () => {
      gone = true;
    };
  }, [backend, householdId, several, usable, queued, unlocked]);

  const duplicate = !several && chosen !== null && held === chosen.file;
  const refused = chosen ? refusal(chosen) : null;
  const about = inspection?.ok ? inspection : null;
  const total = files.length;
  const over = several && !unlocked ? Math.max(usable - room, 0) : 0;
  const now = usable - over;
  const videos = freeLimits.videos;

  const addAll = () => {
    addBatch(backend, householdId, files, { contentLanguage: language, albumKeys, publish });
    choose([]);
    router.replace("/adding");
  };

  /** Skipped if the library has this file already, until the parent says `anyway`. */
  const save = async (anyway: boolean) => {
    if (!chosen) return;
    setBusy("starting");
    setProblem(null);
    try {
      const fingerprint = await fingerprintOf(chosen.file);
      if (fingerprint && !anyway && (await alreadyThere(backend, householdId, fingerprint))) {
        setBusy(null);
        setHeld(chosen.file);
        return;
      }
      const id = await startUpload(backend, householdId, chosen.file, {
        title: title.trim(),
        contentLanguage: language,
        albumKeys,
        ...(fingerprint ? { fingerprint } : {}),
      });
      router.replace({ pathname: "/videos/[id]", params: { id } });
    } catch (error) {
      setBusy(null);
      setProblem(
        error instanceof ApiError && error.refusal.reason
          ? (roomText(error.refusal.reason) ?? failureText(error.refusal.reason))
          : backend.capabilities.deviceLibrary
            ? t`We couldn't add the video. Check the free space on this device and try again.`
            : t`We couldn't reach the server. Check your connection and try again.`,
      );
    }
  };

  return (
    <Page
      title={several ? <Trans>Add videos</Trans> : <Trans>Add a video</Trans>}
      onBack={back}
      footer={
        <>
          {problem && <Problem>{problem}</Problem>}
          {duplicate && (
            <View role="alert" style={styles.duplicate}>
              <Txt weight="label">
                <Trans>Already in your library</Trans>
              </Txt>
              <Txt size="supporting">
                <Trans>This video was added before, so it wasn't added again.</Trans>
              </Txt>
            </View>
          )}
          {several ? (
            <Button
              label={<Plural value={total} one="Add # video" other="Add # videos" />}
              icon={(color) => <Icon name="upload" color={color} />}
              disabled={busy !== null}
              onPress={addAll}
            />
          ) : (
            <Button
              look={duplicate ? "outline" : "primary"}
              label={duplicate ? <Trans>Add anyway</Trans> : <Trans>Save as draft</Trans>}
              icon={(color) => <Icon name="upload" color={color} />}
              busy={busy === "starting"}
              disabled={!chosen || refused !== null || busy !== null}
              onPress={() => save(duplicate)}
            />
          )}
        </>
      }
    >
      <View style={[styles.group, dropping && styles.dropping]}>
        <Txt weight="label">
          {several ? <Trans>Add more videos</Trans> : <Trans>Choose videos</Trans>}
        </Txt>
        {photoPickerAvailable && (
          <Pressable
            role="button"
            aria-label={t`From photos`}
            onPress={() => pick(pickVideosFromPhotos)}
            disabled={busy !== null}
            style={styles.pick}
          >
            <Icon name="image" />
            <View style={styles.grow}>
              <Txt weight="label" numberOfLines={1}>
                <Trans>From photos</Trans>
              </Txt>
            </View>
            <Icon name="chevronRight" />
          </Pressable>
        )}
        <Pressable
          role="button"
          aria-label={photoPickerAvailable ? t`From files` : t`Choose videos`}
          onPress={() => pick(pickVideos)}
          disabled={busy !== null}
          style={styles.pick}
        >
          <Icon name="film" />
          <View style={styles.grow}>
            <Txt weight="label" numberOfLines={1}>
              {photoPickerAvailable ? (
                <Trans>From files</Trans>
              ) : chosen ? (
                chosen.file.name
              ) : (
                <Trans>From this device</Trans>
              )}
            </Txt>
            {!photoPickerAvailable && chosen && <ChosenDetails chosen={chosen} about={about} />}
          </View>
          <Icon name="chevronRight" />
        </Pressable>
        <PickerTip />
        {canDropFiles && (
          <Txt size="supporting">
            {dropping ? (
              <Trans>Let go to add them</Trans>
            ) : (
              <Trans>You can also drag videos onto this page.</Trans>
            )}
          </Txt>
        )}
        {photoPickerAvailable && chosen && (
          <View style={styles.chosen}>
            <Icon name="check" />
            <View style={styles.grow}>
              <Txt weight="label" numberOfLines={1}>
                {chosen.file.name}
              </Txt>
              <ChosenDetails chosen={chosen} about={about} />
            </View>
          </View>
        )}
        {busy === "picking" && photoPickerAvailable && (
          <Txt size="supporting" role="status">
            <Trans>Getting your videos…</Trans>
          </Txt>
        )}
        {busy === "looking" && (
          <Txt size="supporting">
            <Trans>Checking the file…</Trans>
          </Txt>
        )}
        {refused && <Problem>{failureText(refused)}</Problem>}
        <ImportLinkButton look="quiet" />
      </View>

      {several ? (
        <>
          <ChosenList
            files={files}
            onRemove={(file) => {
              discardCopy(file);
              const rest = files.filter((other) => other !== file);
              choose(rest);
              const [only] = rest;
              if (rest.length === 1 && only) {
                setTitle(only.name.replace(/\.[^.]*$/, "").slice(0, titleMaxLength));
              }
            }}
          />
          {over > 0 && (
            <View style={styles.limit}>
              <Txt weight="label">
                {now > 0 ? (
                  <Trans>
                    The free version holds {videos} videos at a time: {now} of these can be added
                    now, and {over} will wait.
                  </Trans>
                ) : (
                  <Trans>
                    The free version holds {videos} videos at a time, and your library is full.
                  </Trans>
                )}
              </Txt>
              <Button
                look="outline"
                label={<Trans>Unlock everything</Trans>}
                icon={(color) => <Icon name="lockKeyhole" color={color} />}
                onPress={() =>
                  router.push({ pathname: "/unlock-everything", params: { why: "videos" } })
                }
              />
            </View>
          )}
          <PublishChoice value={publish} onChange={setPublish} />
          <Txt size="supporting">
            <Trans>Each video is named after its file. You can change the names later.</Trans>
          </Txt>
        </>
      ) : (
        <Field label={t`Video name`} value={title} onChange={setTitle} maxLength={titleMaxLength} />
      )}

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
  duplicate: {
    gap: spacing.xs,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  group: { gap: spacing.s },
  chosen: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    paddingHorizontal: spacing.m,
  },
  grow: { flex: 1 },
  dropping: {
    padding: spacing.s,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.brandPlum,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceLavender,
  },
  list: { gap: spacing.s },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  remove: {
    width: touchTarget.minimum,
    height: touchTarget.minimum,
    alignItems: "center",
    justifyContent: "center",
  },
  limit: {
    gap: spacing.s,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  choice: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
  },
  picked: { backgroundColor: colors.brandMint },
  dot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.brandPlum,
    alignItems: "center",
    justifyContent: "center",
  },
  dotOn: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.brandPlum },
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

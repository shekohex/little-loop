import { Trans, useLingui } from "@lingui/react/macro";
import type { Import } from "@littleloop/shared";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useMember } from "../../../account/Guard.tsx";
import { useBackend } from "../../../backend/BackendProvider.tsx";
import { ApiError } from "../../../backend/errors.ts";
import { Requires } from "../../../backend/Requires.tsx";
import { Button } from "../../../components/Button.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { Illustrated } from "../../../components/Illustrated.tsx";
import { ImportSteps } from "../../../components/ImportSteps.tsx";
import { Page } from "../../../components/Page.tsx";
import { SourceRow } from "../../../components/SourceRow.tsx";
import { Loading, Problem, Unreachable } from "../../../components/Status.tsx";
import { Txt } from "../../../components/Txt.tsx";
import { useRoomText } from "../../../components/words.ts";
import {
  isMoving,
  useImportFailure,
  useSourceName,
  useStageName,
} from "../../../importing/words.ts";
import { duration } from "../../../media/format.ts";
import { useBack, useLoad } from "../../../media/useLoad.ts";
import { Celebration } from "../../../motion/Celebration.tsx";
import { ProgressBar } from "../../../motion/ProgressBar.tsx";
import { Sprite } from "../../../sprites/Sprite.tsx";

/** Screen 11: what the link holds, as far as the site says. */
function Preview({ entry }: { entry: Import }) {
  const backend = useBackend();
  const sourceName = useSourceName();
  return (
    <View style={styles.card}>
      <SourceRow url={entry.url} />
      {entry.hasPreview && (
        <View style={styles.picture}>
          <Image
            source={backend.media.source(backend.media.previewPath(entry.id))}
            style={styles.fill}
            contentFit="contain"
            cachePolicy="memory"
            alt=""
          />
          {entry.durationMs !== null && (
            <View style={styles.length}>
              <Txt size="supporting" weight="label" color={colors.onPlum}>
                {duration(entry.durationMs)}
              </Txt>
            </View>
          )}
        </View>
      )}
      {entry.title && (
        <Txt size="childLabel" weight="heading" numberOfLines={3}>
          {entry.title}
        </Txt>
      )}
      <Txt size="supporting">
        {sourceName(entry.source)}
        {!entry.hasPreview && entry.durationMs !== null && ` · ${duration(entry.durationMs)}`}
      </Txt>
    </View>
  );
}

/** Screen 29. */
function Failure({ entry }: { entry: Import }) {
  const sourceName = useSourceName();
  const failure = useImportFailure()(entry.failure, entry.source);
  return (
    <>
      <SourceRow url={entry.url} />
      {entry.source && (
        <Txt size="supporting" style={styles.centred}>
          {entry.title ?? sourceName(entry.source)}
        </Txt>
      )}
      <Sprite slot="error.generic" size={180} style={styles.art} />
      <View role="alert" style={styles.failure}>
        <View style={styles.line}>
          <Icon name="alert" color={colors.alertCoral} />
          <Txt size="childLabel" weight="heading" style={styles.grow}>
            {failure.title}
          </Txt>
        </View>
        <Txt>{failure.detail}</Txt>
      </View>
    </>
  );
}

function Working({ entry }: { entry: Import }) {
  const stage = useStageName()(entry);
  const percent = Math.round((entry.progress ?? 0) * 100);
  return (
    <>
      <SourceRow url={entry.url} />
      <Illustrated
        picture={entry.state === "probing" ? "import-link" : "video-processing"}
        title={stage}
        detail={
          entry.state === "probing" ? undefined : (
            <Trans>You can leave this screen. The server carries on.</Trans>
          )
        }
      />
      {entry.state === "downloading" && entry.progress !== null && (
        <ProgressBar percent={percent} label={stage} />
      )}
      <ImportSteps state={entry.state} />
      {entry.title && (
        <Txt weight="label" numberOfLines={2} style={styles.centred}>
          {entry.title}
        </Txt>
      )}
    </>
  );
}

function ImportStatus() {
  const backend = useBackend();
  const { household } = useMember();
  const householdId = household?.id ?? "";
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const back = useBack("/imports");
  const { t } = useLingui();
  const roomText = useRoomText();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** It was under way while this screen watched, so finishing is news. */
  const watched = useRef(false);
  const {
    data: entry,
    error,
    reload,
    setData,
  } = useLoad(
    () => backend.importing.get(householdId, id),
    (current) => (isMoving(current) ? 1500 : null),
  );

  if (!entry) {
    if (error === "missing") {
      return (
        <Page title={<Trans>Import status</Trans>} onBack={back}>
          <Illustrated picture="video-unavailable" title={<Trans>This import is gone</Trans>} />
        </Page>
      );
    }
    return error ? <Unreachable onRetry={reload} /> : <Loading />;
  }

  if (isMoving(entry)) watched.current = true;

  const act = async (work: () => Promise<Import>) => {
    setBusy(true);
    setProblem(null);
    try {
      setData(await work());
    } catch (cause) {
      const reason = cause instanceof ApiError ? cause.refusal.reason : undefined;
      setProblem(
        roomText(reason) ??
          (reason === "busy"
            ? t`Several videos are already importing. Wait for one to finish.`
            : cause instanceof ApiError && cause.status === 429
              ? t`You've checked a lot of links. Wait a little, then try again.`
              : t`We couldn't reach the server. Check your connection and try again.`),
      );
    }
    setBusy(false);
  };

  const discard = async () => {
    setBusy(true);
    await backend.importing.discard(householdId, entry.id).catch(() => {});
    router.replace("/imports");
  };

  return (
    <Page
      title={entry.state === "ready" ? <Trans>Import a link</Trans> : <Trans>Import status</Trans>}
      onBack={back}
      footer={
        <>
          {problem && <Problem>{problem}</Problem>}
          {entry.state === "ready" && (
            <>
              <Button
                label={<Trans>Import video</Trans>}
                icon={(color) => <Icon name="download" color={color} />}
                busy={busy}
                onPress={() => act(() => backend.importing.start(householdId, entry.id))}
              />
              <View style={styles.line}>
                <Icon name="pencil" />
                <View style={styles.grow}>
                  <Txt weight="label">
                    <Trans>Saved as a draft</Trans>
                  </Txt>
                  <Txt size="supporting">
                    <Trans>You can review and edit the details in your Library.</Trans>
                  </Txt>
                </View>
              </View>
              <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={discard} />
            </>
          )}
          {isMoving(entry) && (
            <Button look="quiet" label={<Trans>Cancel import</Trans>} onPress={discard} />
          )}
          {entry.state === "draft" && (
            <>
              <Button
                label={<Trans>Review the draft</Trans>}
                icon={(color) => <Icon name="film" color={color} />}
                onPress={() =>
                  router.replace({ pathname: "/videos/[id]", params: { id: entry.id } })
                }
              />
              <Button
                look="quiet"
                label={<Trans>Import another link</Trans>}
                onPress={() => router.replace("/import-link")}
              />
            </>
          )}
          {entry.state === "failed" && (
            <>
              {/* A site that refuses us: the file itself is the way through. */}
              {entry.canRetry && entry.failure !== "provider" && (
                <Button
                  label={<Trans>Try again</Trans>}
                  icon={(color) => <Icon name="replay" color={color} />}
                  busy={busy}
                  onPress={() => act(() => backend.importing.retry(householdId, entry.id))}
                />
              )}
              <Button
                look={entry.canRetry && entry.failure !== "provider" ? "outline" : "primary"}
                label={<Trans>Upload a file instead</Trans>}
                icon={(color) => <Icon name="upload" color={color} />}
                onPress={() => router.replace("/add-video")}
              />
              {entry.canRetry && entry.failure === "provider" && (
                <Button
                  look="outline"
                  label={<Trans>Try again</Trans>}
                  icon={(color) => <Icon name="replay" color={color} />}
                  busy={busy}
                  onPress={() => act(() => backend.importing.retry(householdId, entry.id))}
                />
              )}
              <Button look="quiet" label={<Trans>Remove from the list</Trans>} onPress={discard} />
            </>
          )}
        </>
      }
    >
      {entry.state === "ready" && (
        <>
          <Preview entry={entry} />
          <View style={styles.ready}>
            <Icon name="check" color={colors.onMintAndButter} />
            <Txt weight="label" color={colors.onMintAndButter}>
              <Trans>Ready to import</Trans>
            </Txt>
          </View>
        </>
      )}
      {isMoving(entry) && <Working entry={entry} />}
      {entry.state === "failed" && <Failure entry={entry} />}
      {entry.state === "draft" && (
        <>
          <Illustrated
            art={watched.current ? <Celebration /> : <Sprite slot="parent.done" size={180} />}
            title={<Trans>Saved as draft</Trans>}
            detail={
              <Trans>Your child sees it only after you review it and publish it to an album.</Trans>
            }
          />
          {watched.current && <ImportSteps state="draft" />}
        </>
      )}
    </Page>
  );
}

export default function ImportStatusScreen() {
  return (
    <Requires capability="importer">
      <ImportStatus />
    </Requires>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.m,
    padding: spacing.m,
    borderWidth: 1,
    borderColor: "#22182714",
    borderRadius: radii.card,
  },
  picture: {
    height: 220,
    overflow: "hidden",
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  fill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  length: {
    position: "absolute",
    bottom: spacing.s,
    end: spacing.s,
    paddingHorizontal: spacing.s,
    borderRadius: 6,
    backgroundColor: "#221827CC",
  },
  ready: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.brandMint,
  },
  failure: {
    gap: spacing.s,
    padding: spacing.l,
    borderRadius: radii.card,
    backgroundColor: "#C44C5526",
  },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  grow: { flex: 1 },
  art: { alignSelf: "center" },
  centred: { textAlign: "center" },
});

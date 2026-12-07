/** A video that is not ready yet: still uploading, being prepared, or refused. */
import { Trans, useLingui } from "@lingui/react/macro";
import type { Video } from "@littleloop/shared";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { bytes } from "../media/format.ts";
import { cancelUpload, resumeUpload, useTransfer } from "../upload/uploader.ts";
import { Button } from "./Button.tsx";
import { Illustrated } from "./Illustrated.tsx";
import { Problem } from "./Status.tsx";
import { Txt } from "./Txt.tsx";
import { useFailureText } from "./words.ts";

function Cancel({
  householdId,
  videoId,
  onGone,
}: {
  householdId: string;
  videoId: string;
  onGone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const cancel = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await cancelUpload(householdId, videoId);
      onGone();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <>
      {failed && (
        <Problem>
          <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
        </Problem>
      )}
      <Button look="outline" label={<Trans>Cancel upload</Trans>} busy={busy} onPress={cancel} />
    </>
  );
}

export function Uploading({
  householdId,
  video,
  onGone,
}: {
  householdId: string;
  video: Video;
  onGone: () => void;
}) {
  const { t } = useLingui();
  const transfer = useTransfer(video.id);
  const sent = transfer?.sent ?? video.storedBytes;
  const percent = Math.floor((sent / Math.max(video.sourceBytes, 1)) * 100);
  const sending = transfer?.state === "sending";
  const done = bytes(sent);
  const total = bytes(video.sourceBytes);

  return (
    <Illustrated
      picture="video-processing"
      title={sending ? <Trans>Uploading…</Trans> : <Trans>This upload stopped</Trans>}
      detail={
        sending ? (
          <Trans>Keep this page open until it finishes.</Trans>
        ) : transfer ? (
          <Trans>Check your connection, then continue where it left off.</Trans>
        ) : (
          <Trans>
            It was started somewhere else or before the page was reloaded. Cancel it and add the
            video again.
          </Trans>
        )
      }
    >
      <View
        role="progressbar"
        aria-label={t`Upload progress`}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        style={styles.track}
      >
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
      <Txt weight="label" style={styles.centred}>
        {percent}% · {done} / {total}
      </Txt>
      {transfer?.state === "stopped" && (
        <Button label={<Trans>Continue upload</Trans>} onPress={() => resumeUpload(video.id)} />
      )}
      <Cancel householdId={householdId} videoId={video.id} onGone={onGone} />
    </Illustrated>
  );
}

export function Processing() {
  return (
    <Illustrated
      picture="video-processing"
      title={<Trans>Getting the video ready…</Trans>}
      detail={<Trans>It stays private. You can leave this page and come back.</Trans>}
    />
  );
}

export function Failed({ video }: { video: Video }) {
  const failureText = useFailureText();
  return (
    <Illustrated
      picture="import-failed"
      title={<Trans>This video couldn't be added</Trans>}
      detail={<Txt role="alert">{failureText(video.failure)}</Txt>}
    />
  );
}

const styles = StyleSheet.create({
  track: {
    height: 14,
    overflow: "hidden",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
    marginTop: spacing.s,
  },
  fill: { height: "100%", backgroundColor: colors.brandPlum },
  centred: { textAlign: "center" },
});

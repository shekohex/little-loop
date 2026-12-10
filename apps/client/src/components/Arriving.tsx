/** A video that is not ready yet: still uploading, being prepared, or refused. */
import { Trans, useLingui } from "@lingui/react/macro";
import type { Video } from "@littleloop/shared";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { useBackend } from "../backend/BackendProvider.tsx";
import { isAlreadyAdded } from "../backend/errors.ts";
import { bytes } from "../media/format.ts";
import { ProgressBar } from "../motion/ProgressBar.tsx";
import { useToast } from "../motion/Toast.tsx";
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
  const backend = useBackend();
  const { t } = useLingui();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const cancel = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await cancelUpload(backend, householdId, videoId);
      onGone();
    } catch (error) {
      if (isAlreadyAdded(error)) {
        toast(t`Already added to your child's device`);
        onGone();
        return;
      }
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
  const { capabilities } = useBackend();
  const transfer = useTransfer(video.id);
  const sent = transfer?.sent ?? video.storedBytes;
  const percent = Math.floor((sent / Math.max(video.sourceBytes, 1)) * 100);
  // All sent: the page is only waiting to hear that the server has it.
  const sending =
    transfer?.state === "sending" || transfer?.state === "done" || (!transfer && percent >= 100);
  const waiting = transfer?.state === "waiting";
  const done = bytes(sent);
  const total = bytes(video.sourceBytes);

  return (
    <Illustrated
      picture="video-processing"
      title={
        sending ? (
          <Trans>Uploading…</Trans>
        ) : waiting ? (
          <Trans>Waiting for your child's device</Trans>
        ) : (
          <Trans>This upload stopped</Trans>
        )
      }
      detail={
        waiting ? (
          <Trans>
            It will be sent by itself when this phone and the device are on the same Wi-Fi.
          </Trans>
        ) : sending ? (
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
      <ProgressBar percent={percent} label={t`Upload progress`} />
      <Txt weight="label" style={styles.centred}>
        {percent}% · {done} / {total}
      </Txt>
      {transfer?.state === "stopped" && capabilities.serverUploadResume && (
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
  centred: { textAlign: "center" },
});

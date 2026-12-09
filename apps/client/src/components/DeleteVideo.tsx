/**
 * Deleting from the server: the one thing here that cannot be undone. The
 * server says which albums lose the video, and nothing goes until the parent
 * confirms.
 */
import { Trans } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useBackend } from "../backend/BackendProvider.tsx";
import { ApiError, type Refusal } from "../backend/errors.ts";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { albumLabel } from "../media/format.ts";
import { Button } from "./Button.tsx";
import { Dialog } from "./Dialog.tsx";
import { Icon } from "./Icon.tsx";
import { Problem } from "./Status.tsx";
import { Txt } from "./Txt.tsx";

type Albums = NonNullable<Refusal["albums"]>;

export function DeleteVideo({
  householdId,
  videoId,
  onDeleted,
  failed: empty = false,
}: {
  householdId: string;
  videoId: string;
  onDeleted: () => void;
  /** The video was never added, so there is no file to lose. */
  failed?: boolean;
}) {
  const backend = useBackend();
  const onDevice = backend.capabilities.deviceLibrary;
  const remote = backend.capabilities.lanRemote;
  const { locale } = useLocale();
  const [affected, setAffected] = useState<Albums | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  /** Asks what would be lost. The server deletes nothing without confirmation. */
  const ask = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await backend.library.deleteVideo(householdId, videoId, false);
      onDeleted();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setAffected(error.refusal.albums ?? []);
      } else setFailed(true);
    }
    setBusy(false);
  };

  const destroy = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await backend.library.deleteVideo(householdId, videoId, true);
      setAffected(null);
      onDeleted();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  const problem = failed && (
    <Problem>
      {onDevice ? (
        <Trans>We couldn't delete it. Try again.</Trans>
      ) : remote ? (
        <Trans>
          We couldn't reach your child's device. Check that you're on the same Wi-Fi and try again.
        </Trans>
      ) : (
        <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
      )}
    </Problem>
  );

  if (empty) {
    return (
      <>
        {problem}
        <Button
          look="outline"
          label={<Trans>Remove from library</Trans>}
          icon={(color) => <Icon name="trash" color={color} />}
          busy={busy}
          onPress={destroy}
        />
      </>
    );
  }

  return (
    <View style={styles.danger}>
      <Txt weight="heading">
        {onDevice ? (
          <Trans>Delete from this device</Trans>
        ) : remote ? (
          <Trans>Delete from your child's device</Trans>
        ) : (
          <Trans>Delete from the server</Trans>
        )}
      </Txt>
      <Txt size="supporting">
        <Trans>
          Removes the video and its picture for good. To only keep it from your child, hide it
          instead.
        </Trans>
      </Txt>
      {!affected && problem}
      <Button
        look="outline"
        label={
          onDevice ? (
            <Trans>Delete from this device…</Trans>
          ) : remote ? (
            <Trans>Delete from your child's device…</Trans>
          ) : (
            <Trans>Delete from server…</Trans>
          )
        }
        icon={(color) => <Icon name="trash" color={color} />}
        busy={busy && !affected}
        onPress={ask}
      />
      {affected && (
        <Dialog
          title={<Trans>Delete this video for good?</Trans>}
          onDismiss={() => setAffected(null)}
        >
          <Txt>
            {onDevice ? (
              <Trans>The file is erased from this device. This can't be undone.</Trans>
            ) : remote ? (
              <Trans>The file is erased from your child's device. This can't be undone.</Trans>
            ) : (
              <Trans>The file is erased from your server. This can't be undone.</Trans>
            )}
          </Txt>
          {affected.length === 0 ? (
            <Txt>
              <Trans>It is not in any album.</Trans>
            </Txt>
          ) : (
            <View style={styles.albums}>
              <Txt weight="label">
                <Trans>It will disappear from:</Trans>
              </Txt>
              {affected.map((album) => (
                <Txt key={album.key}>• {albumLabel(album, locale)}</Txt>
              ))}
            </View>
          )}
          {problem}
          <Button
            label={<Trans>Delete permanently</Trans>}
            icon={(color) => <Icon name="trash" color={color} />}
            busy={busy}
            onPress={destroy}
          />
          <Button
            look="quiet"
            label={<Trans>Keep the video</Trans>}
            onPress={() => setAffected(null)}
          />
        </Dialog>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  danger: {
    gap: spacing.s,
    padding: spacing.l,
    borderRadius: radii.card,
    borderWidth: 1.5,
    borderColor: colors.alertCoral,
  },
  albums: { gap: spacing.xs },
});

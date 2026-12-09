/**
 * Deleting an album, which takes no video with it. Said plainly before anything
 * happens.
 */
import { Trans } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useBackend } from "../backend/BackendProvider.tsx";
import { Button } from "./Button.tsx";
import { Dialog } from "./Dialog.tsx";
import { Icon } from "./Icon.tsx";
import { Problem } from "./Status.tsx";
import { Txt } from "./Txt.tsx";

export function DeleteAlbum({
  householdId,
  albumKey,
  name,
  onDeleted,
}: {
  householdId: string;
  albumKey: string;
  name: string;
  onDeleted: () => void;
}) {
  const backend = useBackend();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const destroy = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await backend.library.deleteAlbum(householdId, albumKey);
      setAsking(false);
      onDeleted();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <View style={styles.danger}>
      <Txt weight="heading">
        <Trans>Delete this album</Trans>
      </Txt>
      <Txt size="supporting">
        <Trans>Only the album goes. Its videos stay in your library.</Trans>
      </Txt>
      <Button
        look="outline"
        label={<Trans>Delete album…</Trans>}
        icon={(color) => <Icon name="trash" color={color} />}
        onPress={() => {
          setFailed(false);
          setAsking(true);
        }}
      />
      {asking && (
        <Dialog title={<Trans>Delete this album?</Trans>} onDismiss={() => setAsking(false)}>
          <Txt weight="label">{name}</Txt>
          <Txt>
            <Trans>
              No video is deleted. They stay in your library, in their other albums and, if
              published, in All Videos.
            </Trans>
          </Txt>
          {failed && (
            <Problem>
              <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
            </Problem>
          )}
          <Button label={<Trans>Delete album</Trans>} busy={busy} onPress={destroy} />
          <Button
            look="quiet"
            label={<Trans>Keep the album</Trans>}
            onPress={() => setAsking(false)}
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
});

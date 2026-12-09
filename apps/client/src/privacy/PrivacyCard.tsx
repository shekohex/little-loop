/**
 * Settings, behind the PIN: the privacy policy and, where the library is on this
 * device, a way to delete all of it. Neither is ever shown to a child.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import * as Linking from "expo-linking";
import { useState } from "react";
import { useBackend } from "../backend/BackendProvider.tsx";
import { Button } from "../components/Button.tsx";
import { Dialog } from "../components/Dialog.tsx";
import { SettingRow, SettingsCard } from "../components/Settings.tsx";
import { Problem } from "../components/Status.tsx";
import { Txt } from "../components/Txt.tsx";
import { privacyPolicyUrl } from "../config/privacy.ts";
import { useToast } from "../motion/Toast.tsx";
import { canEraseDeviceData, eraseDeviceData } from "./erase";

function DeleteEverything({ onCancel }: { onCancel: () => void }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <Dialog title={t`Delete all my data on this device?`} onDismiss={onCancel}>
      <Txt>
        <Trans>
          This removes your videos, albums, children, PIN and settings from this device, and any
          phones paired with it. It cannot be undone. Nothing is held anywhere else for us to
          delete.
        </Trans>
      </Txt>
      {failed && (
        <Problem>
          <Trans>Something went wrong, and nothing was deleted. Please try again.</Trans>
        </Problem>
      )}
      <Button
        label={<Trans>Delete everything</Trans>}
        busy={busy}
        onPress={async () => {
          setBusy(true);
          setFailed(false);
          try {
            await eraseDeviceData();
          } catch {
            setBusy(false);
            setFailed(true);
          }
        }}
      />
      <Button look="quiet" label={<Trans>Keep my data</Trans>} onPress={onCancel} disabled={busy} />
    </Dialog>
  );
}

export function PrivacyCard() {
  const { t } = useLingui();
  const { mode } = useBackend();
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);
  const owns = canEraseDeviceData && (mode === "local" || mode === "lan");
  return (
    <>
      <SettingsCard
        icon="lockKeyhole"
        title={<Trans>Privacy</Trans>}
        detail={<Trans>What LittleLoop keeps, and how to remove it.</Trans>}
      >
        <SettingRow
          label={<Trans>Privacy policy</Trans>}
          onPress={() => {
            Linking.openURL(privacyPolicyUrl).catch(() =>
              toast(t`No web browser found on this device`),
            );
          }}
        />
        {owns && (
          <SettingRow
            label={<Trans>Delete all my data on this device</Trans>}
            danger
            onPress={() => setDeleting(true)}
          />
        )}
      </SettingsCard>
      {deleting && <DeleteEverything onCancel={() => setDeleting(false)} />}
    </>
  );
}

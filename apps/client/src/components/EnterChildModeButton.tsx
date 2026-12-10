/**
 * The grown-up's way into child mode. Before the phone is handed over, and only
 * then, it says when a swipe would be enough to get out again.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { useRouter } from "expo-router";
import { useState } from "react";
import { canPin, openPinningSettings, protection } from "../pinning/native";
import { isProtected } from "../pinning/protection.ts";
import { readKeepInApp } from "../pinning/setting.ts";
import { Button } from "./Button.tsx";
import { Dialog } from "./Dialog.tsx";
import { Icon } from "./Icon.tsx";
import { PinProtection, useProtection } from "./PinProtection.tsx";

function BeforeHandingOver({ onStart, onCancel }: { onStart: () => void; onCancel: () => void }) {
  const { t } = useLingui();
  const state = useProtection();
  const safe = isProtected(state);
  return (
    <Dialog title={t`Before you hand over the phone`} onDismiss={onCancel}>
      <PinProtection state={state} />
      {!safe && (
        <Button
          label={<Trans>Open Android settings</Trans>}
          onPress={() => void openPinningSettings()}
        />
      )}
      <Button
        look={safe ? "primary" : "outline"}
        label={safe ? <Trans>Start child mode</Trans> : <Trans>Start child mode anyway</Trans>}
        onPress={onStart}
      />
      <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={onCancel} />
    </Dialog>
  );
}

export function EnterChildModeButton() {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  // Child mode locks parent controls as it opens.
  const start = () => {
    setAsking(false);
    router.replace("/albums");
  };
  const press = async () => {
    if (canPin && !isProtected(protection()) && (await readKeepInApp())) setAsking(true);
    else start();
  };
  return (
    <>
      <Button
        look="mint"
        label={<Trans>Enter child mode</Trans>}
        icon={(color) => <Icon name="play" color={color} />}
        onPress={() => void press()}
      />
      {asking && <BeforeHandingOver onStart={start} onCancel={() => setAsking(false)} />}
    </>
  );
}

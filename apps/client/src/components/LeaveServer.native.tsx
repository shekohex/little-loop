/**
 * The way out of a server that does not answer: from the screens seen before
 * anyone is signed in, back to keeping everything on this device. Nothing is
 * deleted by leaving; the videos on this device are still there. Changing where
 * the videos live is a grown-up's, so the question comes first.
 */
import { Trans } from "@lingui/react/macro";
import { useState } from "react";
import { Modal } from "react-native";
import { readBackendMode, switchBackendMode } from "../backend/mode";
import { Button } from "./Button.tsx";
import { passedGrownUpGate, passGrownUpGate } from "./GrownUpGate.tsx";
import { GrownUpQuestion } from "./GrownUpQuestion.tsx";

export function LeaveServer() {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  if (readBackendMode() !== "self-hosted") return null;

  const leave = () => {
    setBusy(true);
    void switchBackendMode("local");
  };

  if (asking) {
    return (
      <Modal visible animationType="slide" onRequestClose={() => setAsking(false)}>
        <GrownUpQuestion
          onBack={() => setAsking(false)}
          reason={
            <Trans>Answer this to change where the videos live. This part is for grown-ups.</Trans>
          }
          onPass={() => {
            passGrownUpGate();
            setAsking(false);
            leave();
          }}
        />
      </Modal>
    );
  }
  return (
    <Button
      look="quiet"
      label={<Trans>Use this device instead</Trans>}
      busy={busy}
      onPress={() => (passedGrownUpGate() ? leave() : setAsking(true))}
    />
  );
}

/**
 * The grown-up gate for the places that have no PIN to ask for yet: before a
 * PIN exists, or on a device that is not set up. It is the same sum the PIN
 * setup asks, remembered for ten minutes so one pass covers a short series of
 * steps, including a restart of the app between them. It is not proof of age:
 * it only stops small hands. Where a PIN exists, use the PIN (`/unlock`)
 * instead.
 */
import { Trans } from "@lingui/react/macro";
import { type ReactNode, useState } from "react";
import { GrownUpQuestion } from "./GrownUpQuestion.tsx";
import { readPass, writePass } from "./grownUpPass";

const rememberMs = 10 * 60_000;
let passedAt = readPass();

export const passedGrownUpGate = () => {
  const age = Date.now() - passedAt;
  // A clock set back must not stretch the ten minutes.
  return age >= 0 && age < rememberMs;
};

/** The sum was answered right. */
export const passGrownUpGate = () => {
  passedAt = Date.now();
  writePass(passedAt);
};

/** Forgets the pass: once a PIN exists, it is the PIN that is asked. */
export const resetGrownUpGate = () => {
  passedAt = 0;
  writePass(0);
};

export function GrownUpGate({
  onBack,
  children,
  reason,
}: {
  onBack: () => void;
  children: ReactNode;
  reason?: ReactNode;
}) {
  const [passed, setPassed] = useState(passedGrownUpGate);
  if (passed) return children;
  return (
    <GrownUpQuestion
      onBack={onBack}
      reason={reason ?? <Trans>Answer this to continue. This part is for grown-ups.</Trans>}
      onPass={() => {
        passGrownUpGate();
        setPassed(true);
      }}
    />
  );
}

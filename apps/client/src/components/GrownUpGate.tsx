/**
 * The grown-up gate for the places that have no PIN to ask for yet: before a
 * PIN exists, or on a device that is not set up. It is the same sum the PIN
 * setup asks, remembered for ten minutes so one pass covers a short series of
 * steps. It is not proof of age: it only stops small hands. Where a PIN exists,
 * use the PIN (`/unlock`) instead.
 */
import { Trans } from "@lingui/react/macro";
import { type ReactNode, useState } from "react";
import { GrownUpQuestion } from "./GrownUpQuestion.tsx";

const rememberMs = 10 * 60_000;
let passedAt = 0;

export const passedGrownUpGate = () => Date.now() - passedAt < rememberMs;

/** The sum was answered right. */
export const passGrownUpGate = () => {
  passedAt = Date.now();
};

/** Forgets the pass, e.g. when a child's screen comes back. */
export const resetGrownUpGate = () => {
  passedAt = 0;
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

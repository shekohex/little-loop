/**
 * Screen 03: a question for grown-ups, then six digits typed twice. Used for the
 * first PIN, a new one after a reset and the PIN of a newly paired device.
 */
import { Trans } from "@lingui/react/macro";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { pinLength, setPin } from "../pin/pin.ts";
import { Button } from "./Button.tsx";
import { GrownUpQuestion } from "./GrownUpQuestion.tsx";
import { GrownUpsBadge } from "./GrownUpsBadge.tsx";
import { Page, type Step } from "./Page.tsx";
import { PinPad } from "./PinPad.tsx";
import { Problem } from "./Status.tsx";
import { Txt } from "./Txt.tsx";

export function ChoosePin({
  owner,
  questionAnswered = false,
  step,
  onBack,
  footer,
  stillAllowed,
  onRefused,
  onChosen,
}: {
  owner: string;
  /** Something stronger than the question has already proved a grown-up is here. */
  questionAnswered?: boolean;
  step?: Step;
  onBack?: () => void;
  footer?: ReactNode;
  /** Asked again just before saving, as the screen may have sat open. */
  stillAllowed: () => Promise<boolean>;
  onRefused: () => void;
  onChosen: () => Promise<void>;
}) {
  const [passed, setPassed] = useState(questionAnswered);
  const [first, setFirst] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"mismatch" | "save" | null>(null);
  const [shaking, setShaking] = useState(false);
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(later.current), []);

  if (!passed) {
    return (
      <GrownUpQuestion step={step} onBack={onBack} footer={footer} onPass={() => setPassed(true)} />
    );
  }

  const submit = async () => {
    if (first === null) {
      setFirst(value);
      setValue("");
      setProblem(null);
      return;
    }
    if (value !== first) {
      setProblem("mismatch");
      setShaking(true);
      later.current = setTimeout(() => {
        setShaking(false);
        setFirst(null);
        setValue("");
      }, 500);
      return;
    }
    setBusy(true);
    try {
      if (!(await stillAllowed())) return onRefused();
      await setPin(owner, value);
      await onChosen();
    } catch {
      setProblem("save");
      setBusy(false);
    }
  };

  return (
    <Page
      step={step}
      onBack={
        first === null
          ? onBack
          : () => {
              setFirst(null);
              setValue("");
            }
      }
      footer={
        <Button
          label={<Trans>Continue</Trans>}
          busy={busy}
          disabled={value.length < pinLength || shaking}
          onPress={submit}
        />
      }
    >
      <Txt size="screenHeading" weight="heading" role="heading" style={styles.centred}>
        {first === null ? <Trans>Set a parent PIN</Trans> : <Trans>Enter the PIN again</Trans>}
      </Txt>
      <GrownUpsBadge />
      <Txt style={styles.centred}>
        <Trans>Use a PIN to keep your child in their safe space.</Trans>
      </Txt>
      {problem && (
        <Problem>
          {problem === "mismatch" ? (
            <Trans>The PINs don't match. Start again.</Trans>
          ) : (
            <Trans>Couldn't save the PIN on this device. Try again.</Trans>
          )}
        </Problem>
      )}
      <PinPad
        value={value}
        onChange={setValue}
        disabled={busy || shaking}
        result={shaking ? "wrong" : null}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
});

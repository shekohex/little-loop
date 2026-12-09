import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { colors, fontFamily, fontSize, radii, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, TextInput, useWindowDimensions } from "react-native";
import { art } from "../media/artwork.ts";
import { answer, newQuestion, pausedUntil } from "../pin/grownUp.ts";
import { useSecondsUntil } from "../pin/useSecondsUntil.ts";
import { Button } from "./Button.tsx";
import { GrownUpsBadge } from "./GrownUpsBadge.tsx";
import type { Step } from "./Page.tsx";
import { Page } from "./Page.tsx";
import { Problem } from "./Status.tsx";
import { Txt } from "./Txt.tsx";

/** Asked before a PIN can be chosen, so a child alone cannot set one. */
export function GrownUpQuestion({
  onPass,
  onBack,
  step,
  footer,
  reason,
}: {
  onPass: () => void;
  onBack?: () => void;
  step?: Step;
  footer?: ReactNode;
  /** What passing is for. Defaults to choosing a PIN. */
  reason?: ReactNode;
}) {
  const { t } = useLingui();
  const short = useWindowDimensions().height < 760;
  const [question, setQuestion] = useState(newQuestion);
  const [value, setValue] = useState("");
  const [wrong, setWrong] = useState(false);
  const [until, setUntil] = useState(0);
  const wait = useSecondsUntil(until);

  useEffect(() => {
    void pausedUntil().then(setUntil);
  }, []);

  const submit = async () => {
    if (!value || wait > 0) return;
    const result = await answer(question, Number(value));
    if (result.ok) return onPass();
    setValue("");
    setWrong(true);
    setUntil(result.pausedUntil);
    setQuestion(newQuestion());
  };

  // A sum reads left to right in both languages.
  const sum = `⁦${question.left} × ${question.right} =⁩`;

  return (
    <Page
      step={step}
      onBack={onBack}
      footer={
        <>
          <Button label={<Trans>Continue</Trans>} disabled={!value || wait > 0} onPress={submit} />
          {footer}
        </>
      }
    >
      <Txt size="screenHeading" weight="heading" role="heading" style={styles.centred}>
        <Trans>A question for grown-ups</Trans>
      </Txt>
      <GrownUpsBadge />
      {!short && (
        <Image
          source={art("mascot-elephant-thinking")}
          style={styles.picture}
          contentFit="contain"
          alt=""
        />
      )}
      <Txt style={styles.centred}>{reason ?? <Trans>Answer this to choose a PIN.</Trans>}</Txt>
      <Txt size="screenHeading" weight="heading" style={styles.centred}>
        {sum}
      </Txt>
      <TextInput
        value={value}
        onChangeText={(text) => setValue(text.replace(/\D/g, "").slice(0, 3))}
        onSubmitEditing={submit}
        editable={wait === 0}
        inputMode="numeric"
        aria-label={t`Your answer`}
        autoComplete="off"
        style={[styles.input, { fontFamily: fontFamily("latin", "adult", "heading") }]}
      />
      {wait > 0 ? (
        <Problem>
          <Plural
            value={wait}
            one="Too many wrong tries. Wait # second."
            other="Too many wrong tries. Wait # seconds."
          />
        </Problem>
      ) : (
        wrong && (
          <Problem>
            <Trans>That's not it. Here is another one.</Trans>
          </Problem>
        )
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
  picture: { alignSelf: "center", width: 150, height: 134 },
  input: {
    alignSelf: "center",
    width: 140,
    minHeight: 64,
    borderWidth: 1.5,
    borderColor: "#22182740",
    borderRadius: radii.control,
    paddingHorizontal: spacing.m,
    fontSize: fontSize.screenHeading,
    textAlign: "center",
    color: colors.textInk,
    backgroundColor: "#FFFFFF",
  },
});

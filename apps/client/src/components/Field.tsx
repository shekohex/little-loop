import { colors, fontFamily, fontSize, radii, spacing } from "@littleloop/ui-tokens";
import { StyleSheet, TextInput, View } from "react-native";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { Txt } from "./Txt.tsx";

/** A labelled text box. `language` is that of what is typed, not of the screen. */
export function Field({
  label,
  value,
  onChange,
  maxLength,
  language,
  multiline = false,
  address = false,
  secret = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  language?: "ar-EG" | "en";
  multiline?: boolean;
  /** A web address: typed left to right, as it is. */
  address?: boolean;
  /** A password-like value: hidden while typed. */
  secret?: boolean;
}) {
  const { locale } = useLocale();
  const arabic = !address && !secret && (language ?? locale) === "ar-EG";
  return (
    <View style={styles.field}>
      <Txt weight="label">{label}</Txt>
      <TextInput
        value={value}
        onChangeText={onChange}
        maxLength={maxLength}
        multiline={multiline}
        aria-label={label}
        autoComplete="off"
        {...(address
          ? { autoCapitalize: "none", autoCorrect: false, inputMode: "url" as const }
          : {})}
        {...(secret
          ? { secureTextEntry: true, autoCapitalize: "none", autoCorrect: false, spellCheck: false }
          : {})}
        style={[
          styles.input,
          multiline && styles.tall,
          {
            fontFamily: fontFamily(arabic ? "arabic" : "latin", "adult", "body"),
            textAlign: arabic ? "right" : "left",
            writingDirection: arabic ? "rtl" : "ltr",
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.s },
  input: {
    minHeight: 52,
    paddingHorizontal: spacing.l,
    borderWidth: 1.5,
    borderColor: "#22182740",
    borderRadius: radii.control,
    fontSize: fontSize.body,
    color: colors.textInk,
    backgroundColor: "#FFFFFF",
  },
  tall: { minHeight: 96, paddingVertical: spacing.m, textAlignVertical: "top" },
});

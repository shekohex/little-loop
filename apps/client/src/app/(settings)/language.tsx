/** Screen 24: the language of the app's own words, never of a video. */
import { Trans, useLingui } from "@lingui/react/macro";
import { type Locale, locales } from "@littleloop/i18n";
import { colors, fontFamily, fontSize, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "../../components/Icon.tsx";
import { Page } from "../../components/Page.tsx";
import { Txt } from "../../components/Txt.tsx";
import { useLocale } from "../../locale/LocaleProvider.tsx";
import { art } from "../../media/artwork.ts";
import { useBack } from "../../media/useLoad.ts";

/** Each language in its own words and letters. */
const own: Record<Locale, string> = { "ar-EG": "العربي المصري", en: "English" };

export default function Language() {
  const { t } = useLingui();
  const back = useBack("/settings");
  const { locale, setLocale } = useLocale();

  return (
    <Page title={<Trans>Language</Trans>} onBack={back}>
      <Image source={art("language-choice")} style={styles.picture} contentFit="contain" alt="" />
      <View>
        <Txt size="screenHeading" weight="heading" role="heading" style={styles.centred}>
          <Trans>Choose the app language</Trans>
        </Txt>
        <Txt style={styles.centred}>
          <Trans>This changes the app's menus and controls, not the videos' language.</Trans>
        </Txt>
      </View>
      <View role="radiogroup" aria-label={t`Choose the app language`} style={styles.choices}>
        {locales.map((option) => {
          const chosen = option === locale;
          return (
            <Pressable
              key={option}
              role="radio"
              aria-checked={chosen}
              onPress={() => setLocale(option)}
              style={[styles.choice, chosen && styles.chosen]}
            >
              <View style={[styles.mark, chosen && styles.markChosen]}>
                {chosen && <Icon name="check" size={18} color={colors.onPlum} />}
              </View>
              <View style={styles.grow}>
                <Text
                  style={[
                    styles.own,
                    {
                      fontFamily: fontFamily(
                        option === "en" ? "latin" : "arabic",
                        "adult",
                        "heading",
                      ),
                    },
                  ]}
                >
                  {own[option]}
                </Text>
                {/* In Arabic this would only say the name again. */}
                {option === "ar-EG" && locale !== "ar-EG" && (
                  <Txt size="supporting">
                    <Trans>Egyptian Arabic</Trans>
                  </Txt>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  picture: { alignSelf: "center", width: 220, height: 160 },
  centred: { textAlign: "center" },
  choices: { gap: spacing.m },
  choice: {
    minHeight: touchTarget.child + spacing.l,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.l,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182720",
  },
  chosen: { backgroundColor: "#A5F3D366", borderColor: colors.brandPlum },
  mark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#22182766",
    alignItems: "center",
    justifyContent: "center",
  },
  markChosen: { backgroundColor: colors.brandPlum, borderColor: colors.brandPlum },
  grow: { flex: 1, alignItems: "flex-start" },
  own: { fontSize: fontSize.childLabel, lineHeight: 30, color: colors.textInk },
});

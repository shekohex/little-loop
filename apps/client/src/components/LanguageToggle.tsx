import { useLingui } from "@lingui/react/macro";
import { localeNames, locales } from "@littleloop/i18n";
import { colors, fontFamily, fontSize, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLocale } from "../locale/LocaleProvider.tsx";

export function LanguageToggle() {
  const { t } = useLingui();
  const { locale, setLocale } = useLocale();
  return (
    <View style={styles.row} role="radiogroup" aria-label={t`Language`}>
      {locales.map((option, index) => (
        <View key={option} style={styles.item}>
          {index > 0 && <View style={styles.divider} />}
          <Pressable
            role="radio"
            aria-checked={option === locale}
            onPress={() => setLocale(option)}
            style={styles.target}
          >
            <View style={[styles.pill, option === locale && styles.selected]}>
              <Text
                style={[
                  styles.label,
                  {
                    fontFamily: fontFamily(option === "en" ? "latin" : "arabic", "adult", "label"),
                  },
                ]}
              >
                {localeNames[option]}
              </Text>
            </View>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "center", alignItems: "center" },
  item: { flexDirection: "row", alignItems: "center" },
  divider: { width: 1, height: 24, marginHorizontal: spacing.l, backgroundColor: "#22182733" },
  target: { minHeight: touchTarget.minimum, justifyContent: "center" },
  pill: { paddingHorizontal: spacing.l, paddingVertical: spacing.xs, borderRadius: 999 },
  selected: { backgroundColor: colors.brandMint },
  label: { color: colors.textInk, fontSize: fontSize.body, lineHeight: 26 },
});

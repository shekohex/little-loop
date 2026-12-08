import { setupI18n } from "@lingui/core";
import { defaultLocale, type Locale, locales } from "@littleloop/shared/locale";
// Compiled from the .po files beside them by `pnpm codegen`.
import { messages as arabic } from "./locales/ar-EG.ts";
import { messages as english } from "./locales/en.ts";

const catalogs = { "ar-EG": arabic, en: english } as const;

export const i18n = setupI18n();

/**
 * Western digits in both languages (docs/decisions.md): codes, the PIN keypad,
 * durations and sizes already read that way, so counts and dates do too.
 */
export const formattingLocale: Record<Locale, string> = {
  "ar-EG": "ar-EG-u-nu-latn",
  en: "en-GB",
};

export const activateLocale = (locale: Locale) => {
  i18n.loadAndActivate({
    locale,
    locales: formattingLocale[locale],
    messages: catalogs[locale],
  });
};

export const direction = (locale: Locale) => (locale === "ar-EG" ? "rtl" : "ltr");

/** Each language named in itself, as shown on the switch. */
export const localeNames: Record<Locale, string> = { "ar-EG": "العربية", en: "English" };

export const isLocale = (value: unknown): value is Locale => locales.includes(value as Locale);

export { defaultLocale, type Locale, locales };

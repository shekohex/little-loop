import { direction, type Locale } from "@littleloop/i18n";

/** Web: the document's direction mirrors the whole layout. */
export const applyDirection = (locale: Locale) => {
  if (typeof document === "undefined") return;
  document.documentElement.lang = locale;
  document.documentElement.dir = direction(locale);
};

import { isLocale, type Locale } from "@littleloop/i18n";

const key = "littleloop.locale";

// Web only for now; native keeps the default until it gets its own storage.
export const readLocale = (): Locale | undefined => {
  try {
    const value = globalThis.localStorage?.getItem(key);
    return isLocale(value) ? value : undefined;
  } catch {
    return undefined;
  }
};

export const writeLocale = (locale: Locale) => {
  try {
    globalThis.localStorage?.setItem(key, locale);
  } catch {
    // Private browsing: the choice just lasts for this visit.
  }
};

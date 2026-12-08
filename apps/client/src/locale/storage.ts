/**
 * Web: the language chosen on this device, and whether that choice still has to
 * reach the adult's account.
 */
import { isLocale, type Locale } from "@littleloop/i18n";

const key = "littleloop.locale";
const unsaved = "littleloop.locale-unsaved";

const get = (name: string) => {
  try {
    return globalThis.localStorage?.getItem(name) ?? null;
  } catch {
    return null;
  }
};

const set = (name: string, value: string | null) => {
  try {
    if (value === null) globalThis.localStorage?.removeItem(name);
    else globalThis.localStorage?.setItem(name, value);
  } catch {
    // Private browsing: the choice just lasts for this visit.
  }
};

export const readLocale = (): Locale | undefined => {
  const value = get(key);
  return isLocale(value) ? value : undefined;
};

export const writeLocale = (locale: Locale) => set(key, locale);

export const choiceUnsaved = () => get(unsaved) !== null;
export const markChoiceUnsaved = () => set(unsaved, "1");
/** Only if nothing else was chosen while it was being saved. */
export const markChoiceSaved = (locale: Locale) => {
  if (readLocale() === locale) set(unsaved, null);
};

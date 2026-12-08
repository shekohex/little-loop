/** Android: as on web, kept where it can be read before the first screen. */
import { isLocale, type Locale } from "@littleloop/i18n";
import * as SecureStore from "expo-secure-store";

const key = "littleloop.locale";
const unsaved = "littleloop.locale-unsaved";

const get = (name: string) => {
  try {
    return SecureStore.getItem(name);
  } catch {
    return null;
  }
};

export const readLocale = (): Locale | undefined => {
  const value = get(key);
  return isLocale(value) ? value : undefined;
};

export const writeLocale = (locale: Locale) => SecureStore.setItem(key, locale);

export const choiceUnsaved = () => get(unsaved) === "1";
export const markChoiceUnsaved = () => SecureStore.setItem(unsaved, "1");
export const markChoiceSaved = (locale: Locale) => {
  if (readLocale() === locale) SecureStore.setItem(unsaved, "0");
};

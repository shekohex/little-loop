import { direction, type Locale } from "@littleloop/i18n";
import { reloadAppAsync } from "expo";
import * as SecureStore from "expo-secure-store";
import { I18nManager } from "react-native";

/** The direction a reload was last asked for, so one that cannot take never loops. */
const asked = "littleloop.direction-asked";

/**
 * Android lays out right to left only from the start of the app, so a change of
 * direction restarts it.
 */
export const applyDirection = (locale: Locale) => {
  const rtl = direction(locale) === "rtl";
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  if (I18nManager.isRTL === rtl) {
    SecureStore.setItem(asked, "");
    return;
  }
  if (SecureStore.getItem(asked) === String(rtl)) return;
  SecureStore.setItem(asked, String(rtl));
  void reloadAppAsync("Layout direction changed");
};

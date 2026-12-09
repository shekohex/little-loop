/**
 * Android: several grown-up steps restart the app (choosing where the videos
 * live, connecting to a server, a change of language direction), so the time of
 * the last pass is kept outside the JavaScript, or the question is asked twice.
 */
import * as SecureStore from "expo-secure-store";

const key = "littleloop.grown-up-passed";

export const readPass = (): number => {
  try {
    return Number(SecureStore.getItem(key)) || 0;
  } catch {
    return 0;
  }
};

export const writePass = (at: number): void => {
  try {
    SecureStore.setItem(key, String(at));
  } catch {
    // Not kept: the question is simply asked again after a restart.
  }
};

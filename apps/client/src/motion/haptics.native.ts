/**
 * Android's own touch feedback, which follows the system's setting and needs no
 * vibration permission.
 */
import { AndroidHaptics, performAndroidHapticsAsync } from "expo-haptics";
import type { Haptic } from "./haptics.ts";

const kinds: Record<Haptic, AndroidHaptics> = {
  tap: AndroidHaptics.Keyboard_Tap,
  success: AndroidHaptics.Confirm,
  error: AndroidHaptics.Reject,
  pick: AndroidHaptics.Drag_Start,
};

export const buzz = (kind: Haptic) => {
  // Older versions of Android lack some of these.
  void performAndroidHapticsAsync(kinds[kind]).catch(() => {});
};

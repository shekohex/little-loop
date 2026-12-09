/**
 * Android: the phone's own screen lock (PIN, pattern, password or biometrics),
 * asked for through the system prompt. The app never sees what was entered.
 */
import * as LocalAuthentication from "expo-local-authentication";

/** Does this phone have a screen lock at all? Without one there is nothing to ask. */
export const deviceLockSet = async () => {
  try {
    return (
      (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE
    );
  } catch {
    return false;
  }
};

/** `true` if the person unlocked it just now. */
export const proveDeviceOwner = async (prompt: string) => {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: prompt,
      // The screen lock is the point: biometrics alone would let a child's face in too.
      disableDeviceFallback: false,
    });
    return result.success;
  } catch {
    return false;
  }
};

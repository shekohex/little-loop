import { PermissionsAndroid, Platform } from "react-native";

/** Android 13 and later ask before a notification may show; the service runs either way. */
export const askNotifications = async () => {
  if (Number(Platform.Version) < 33) return true;
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
};

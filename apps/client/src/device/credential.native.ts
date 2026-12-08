import * as SecureStore from "expo-secure-store";

/** Android: the device credential is a bearer token kept in the keystore. */
const key = "littleloop.device-token";

export const credentialDelivery: "cookie" | "token" = "token";
export const deviceToken = () => SecureStore.getItem(key);
export const keepDeviceToken = async (token: string | null) => {
  if (token) await SecureStore.setItemAsync(key, token);
};
export const dropDeviceToken = () => SecureStore.deleteItemAsync(key);

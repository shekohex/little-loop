import * as SecureStore from "expo-secure-store";

/** Small values that stay on this device. Android: the keystore. */
export const deviceStore = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};

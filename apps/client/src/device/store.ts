/** Small values that stay on this device. Web and PWA: browser storage. */
export const deviceStore = {
  get: async (key: string) => globalThis.localStorage.getItem(key),
  set: async (key: string, value: string) => globalThis.localStorage.setItem(key, value),
  remove: async (key: string) => globalThis.localStorage.removeItem(key),
};

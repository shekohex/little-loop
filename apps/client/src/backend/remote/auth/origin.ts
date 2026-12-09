/** Web: the app is served by its own server, and stays with it. */
export const serverOrigin = globalThis.location?.origin ?? "";
export const defaultOrigin = serverOrigin;

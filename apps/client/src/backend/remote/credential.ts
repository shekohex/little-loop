/**
 * Web: the device credential is a cookie the page cannot read, which the browser
 * sends under `/api/child` by itself.
 */
export const credentialDelivery: "cookie" | "token" = "cookie";
export const deviceToken = (): string | null => null;
export const keepDeviceToken = async (_token: string | null) => {};
export const dropDeviceToken = async () => {};

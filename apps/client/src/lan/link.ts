/** Web: a page cannot hold a TLS identity or listen on the home network. */
export const lanLink = null;

/** Web: there is no camera screen to open, and pairing a LAN device is Android only. */
export const scanQrCode = async (_prompt: string): Promise<string | null> => null;

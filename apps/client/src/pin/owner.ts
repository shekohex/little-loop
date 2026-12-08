/**
 * Whose PIN a device keeps: the signed-in adult's, so one adult's PIN never
 * opens another's session, or the device's own when it is a paired child device.
 */
export const deviceOwner = "device";

/** How long after pairing a child device may choose its PIN. */
export const pairingGraceSeconds = 10 * 60;

/** Web: there is no phone lock to ask, and the web app has accounts anyway. */
export const deviceLockSet = async () => false;

export const proveDeviceOwner = async (_prompt: string) => false;

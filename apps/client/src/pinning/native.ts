/**
 * Web and iPhone: a page or an iOS app cannot pin itself. There a parent turns
 * on the system's Guided Access instead.
 */
export const canPin: boolean = false;

export const isPinned = () => false;

export const pin = async () => false;

export const unpin = async () => {};

export const openPinningSettings = async () => false;

export const setImmersive = (_immersive: boolean) => {};

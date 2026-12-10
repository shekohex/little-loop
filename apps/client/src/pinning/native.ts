/**
 * Web and iPhone: a page or an iOS app cannot pin itself. There a parent turns
 * on the system's Guided Access instead.
 */
import type { Protection } from "./protection.ts";

export const canPin: boolean = false;

export const isPinned = () => false;

export const pin = async () => false;

export const unpin = async () => {};

export const protection = (): Protection => ({ screenLock: false, lockOnUnpin: "unknown" });

export const openPinningSettings = async () => false;

export const setImmersive = (_immersive: boolean) => {};

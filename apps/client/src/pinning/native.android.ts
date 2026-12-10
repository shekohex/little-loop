/** Android's app pinning (`modules/screen-pin`). */
import { requireNativeModule } from "expo";
import type { Protection } from "./protection.ts";

const native = requireNativeModule<{
  isPinned(): boolean;
  pin(): Promise<boolean>;
  unpin(): Promise<void>;
  openSettings(): Promise<boolean>;
  protection(): Protection;
  setImmersive(immersive: boolean): Promise<void>;
}>("ScreenPin");

export const canPin: boolean = true;

export const isPinned = () => native.isPinned();

export const pin = () => native.pin();

export const unpin = () => native.unpin();

export const protection = () => native.protection();

export const openPinningSettings = () => native.openSettings();

export const setImmersive = (immersive: boolean) => void native.setImmersive(immersive);

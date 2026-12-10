/** Android's app pinning (`modules/screen-pin`). */
import { requireNativeModule } from "expo";
import type { HomeApp } from "./homeApp.ts";
import type { Protection } from "./protection.ts";

const native = requireNativeModule<{
  isPinned(): boolean;
  pin(): Promise<boolean>;
  unpin(): Promise<void>;
  openSettings(): Promise<boolean>;
  protection(): Protection;
  homeApp(): HomeApp;
  setHomeApp(on: boolean): void;
  setChildAtHome(child: boolean): void;
  openHomeSettings(): Promise<boolean>;
  setImmersive(immersive: boolean): Promise<void>;
}>("ScreenPin");

export const canPin: boolean = true;

export const isPinned = () => native.isPinned();

export const pin = () => native.pin();

export const unpin = () => native.unpin();

export const protection = () => native.protection();

export const homeApp = () => native.homeApp();

export const setHomeApp = (on: boolean) => native.setHomeApp(on);

export const setChildAtHome = (child: boolean) => native.setChildAtHome(child);

export const openHomeSettings = () => native.openHomeSettings();

export const openPinningSettings = () => native.openSettings();

export const setImmersive = (immersive: boolean) => void native.setImmersive(immersive);

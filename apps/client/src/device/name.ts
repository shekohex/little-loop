import type { DevicePlatform } from "@littleloop/shared/devices";

/** What a device is called until a parent renames it. Product names, as they are. */
export const defaultDeviceName: Record<DevicePlatform, string> = {
  android: "Android",
  iphone: "iPhone",
  ipad: "iPad",
  web: "Web",
};

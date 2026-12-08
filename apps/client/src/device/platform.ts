import type { DevicePlatform } from "@littleloop/shared/devices";

export const devicePlatform = (): DevicePlatform => {
  const agent = navigator.userAgent;
  if (/iPhone|iPod/.test(agent)) return "iphone";
  // An iPad asks for desktop pages, but only it has a Mac that takes fingers.
  if (/iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) {
    return "ipad";
  }
  return /Android/.test(agent) ? "android" : "web";
};

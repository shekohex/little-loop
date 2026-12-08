/** The household's switches as last heard, for opening without a connection. */
import type { MotionSettings } from "@littleloop/shared/sprites";
import { deviceStore } from "../device/store";

const key = "littleloop.motion";

export const readMotion = async () => {
  const stored = await deviceStore.get(key);
  return stored ? (JSON.parse(stored) as MotionSettings) : null;
};

export const writeMotion = (settings: MotionSettings) =>
  deviceStore.set(key, JSON.stringify(settings));

export const forgetMotion = () => deviceStore.remove(key);

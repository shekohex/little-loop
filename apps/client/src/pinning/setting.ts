/**
 * "Keep my child in LittleLoop", kept on this device: pinning is the phone's own,
 * so it is not a household setting.
 */
import { deviceStore } from "../device/store";

const key = "littleloop.keep-in-app";

/** On until a grown-up says otherwise: Android pins with nothing set up beforehand. */
export const readKeepInApp = async () => (await deviceStore.get(key)) !== "off";

export const saveKeepInApp = (on: boolean) => deviceStore.set(key, on ? "on" : "off");

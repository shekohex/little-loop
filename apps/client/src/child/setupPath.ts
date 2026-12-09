/**
 * How a grown-up said a child's device will be managed, kept until the setup it
 * leads to reaches its pairing screen. Both ways restart the app on the way.
 */
import { deviceStore } from "../device/store";

/** `wifi`: a parent's phone on the home network. `server`: the family's own server. */
export type SetupPath = "wifi" | "server";

const key = "littleloop.child-setup";

export const setupPath = {
  get: () => deviceStore.get(key).catch(() => null),
  set: (path: SetupPath) => deviceStore.set(key, path),
  clear: () => deviceStore.remove(key),
};

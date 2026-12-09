/**
 * "Delete all my data on this device": the library's videos, pictures and
 * database, the paired phones and keys, the PIN, the mode and every setting.
 * Nothing is sent anywhere; there is nothing of ours to ask to delete. The app
 * starts again as if just installed.
 */
import { reloadAppAsync } from "expo";
import { lanLink } from "../lan/link.native.ts";

export const canEraseDeviceData = true;

export const eraseDeviceData = async () => {
  await lanLink.eraseAll();
  await reloadAppAsync("Deleted everything on this device");
};

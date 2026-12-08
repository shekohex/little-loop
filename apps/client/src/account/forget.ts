/**
 * Everything on this device that belongs to a household. Goes when access ends:
 * sign-out, revocation, unpairing, another household or another server.
 */
import { Image } from "expo-image";
import { dropKeptFeed } from "../child/keptFeed.ts";
import { downloads } from "../downloads";

export const forgetHouseholdData = async () => {
  dropKeptFeed();
  downloads.removeAll();
  await Promise.allSettled([Image.clearMemoryCache(), Image.clearDiskCache()]);
};

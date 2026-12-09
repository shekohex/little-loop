/**
 * Everything on this device that belongs to a household. Goes when access ends:
 * sign-out, revocation, unpairing, another household or another server.
 */
import { Image } from "expo-image";
import type { Backend } from "../backend/types.ts";
import { dropKeptFeed } from "../child/keptFeed.ts";
import { forgetMotion } from "../motion/kept.ts";
import { forgetSprites } from "../sprites/store.ts";

export const forgetHouseholdData = async (backend: Pick<Backend, "downloads">) => {
  dropKeptFeed();
  backend.downloads.removeAll();
  await Promise.allSettled([
    Image.clearMemoryCache(),
    Image.clearDiskCache(),
    forgetSprites(),
    forgetMotion(),
  ]);
};

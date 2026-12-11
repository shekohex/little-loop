/**
 * Everything on this device that belongs to a household. Goes when access ends:
 * sign-out, revocation, unpairing, another household or another server.
 */
import { Image } from "expo-image";
import type { Backend } from "../backend/types.ts";
import { dropKeptFeed } from "../child/keptFeed.ts";
import { forgetChildren } from "../children/kept.ts";
import { entitlement } from "../entitlement/entitlement.ts";
import { forgetMotion } from "../motion/kept.ts";
import { forgetSprites } from "../sprites/store.ts";
import { forgetBatch } from "../upload/batch.ts";

export const forgetHouseholdData = async (backend: Pick<Backend, "downloads">) => {
  dropKeptFeed();
  forgetBatch();
  // Another parent's word belongs to that household on that server, not to this phone.
  entitlement.setHousehold(false);
  backend.downloads.removeAll();
  await Promise.allSettled([
    Image.clearMemoryCache(),
    Image.clearDiskCache(),
    forgetSprites(),
    forgetMotion(),
    forgetChildren(),
  ]);
};

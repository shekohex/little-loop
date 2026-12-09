/** The full build has no store and nothing to buy. */
import type { BuyResult, PriceResult, RestoreResult } from "./billing.ts";

export type { BuyResult, PriceResult, RestoreResult };
export const unlockProductId = "household_unlock";

export const billing = {
  price: async (): Promise<PriceResult> => ({ status: "unavailable" }),
  buy: async (): Promise<BuyResult> => "unavailable",
  refresh: async (): Promise<"checked" | "unavailable"> => "unavailable",
  restore: async (): Promise<RestoreResult> => "unavailable",
  close: async () => {},
};

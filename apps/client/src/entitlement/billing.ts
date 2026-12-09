/**
 * Google Play Billing for the one product, `household_unlock` (a non-consumable
 * in-app product), through `expo-iap` (OpenIAP; see docs/decisions.md for why).
 *
 * Everything here is for a grown-up and runs behind the adult gate: the store
 * connection is opened only when a grown-up has unlocked the parent side and
 * either opens the unlock screen or the app checks the purchase again
 * (`refresh`). A child's device, and the child's feed, never touch Play.
 *
 * - Acknowledged: a purchase that has not been acknowledged is, here
 *   (`finishTransaction`, non-consumable), at once and again at every refresh
 *   until it works. Play refunds an unacknowledged purchase after three days.
 * - Restore ("I already paid"): the same refresh, asked for by the grown-up. Play
 *   keeps ownership with the Google account, so a reinstall or a new phone finds
 *   it with no server of ours.
 * - Pending (cash, a slow bank): nothing is unlocked yet; the screen says so, and
 *   the next refresh sees it paid.
 * - Revoked (a refund): the next refresh finds no purchase and locks the limits
 *   again for new videos, albums, children and devices. Nothing already stored
 *   is touched.
 * - Offline: Play is not asked, and the answer cached in `entitlement.ts` stands.
 *
 * What the household learns from this is a yes or a no. The purchase token never
 * leaves this file.
 */
import {
  ErrorCode,
  endConnection,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  type Purchase,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
} from "expo-iap";
import { entitlement } from "./entitlement.ts";

export const unlockProductId = "household_unlock";

export type PriceResult =
  | { readonly status: "ok"; readonly price: string }
  /** Play answered, and has no such product (not created yet, or not in this country). */
  | { readonly status: "no-product" }
  /** Play is not here: no Google Play on this device, or it did not answer. */
  | { readonly status: "unavailable" };

export type BuyResult =
  | "bought"
  | "pending"
  | "cancelled"
  | "no-product"
  | "unavailable"
  | "already-owned"
  | "failed";

export type RestoreResult = "restored" | "nothing" | "unavailable";

let connecting: Promise<boolean> | null = null;
let listening = false;
let waiting: ((result: BuyResult) => void) | null = null;

const mine = (purchases: ReadonlyArray<Purchase>) =>
  purchases.filter((purchase) => purchase.productId === unlockProductId);

const isAcknowledged = (purchase: Purchase) =>
  "isAcknowledgedAndroid" in purchase && purchase.isAcknowledgedAndroid === true;

/** Counts a purchase Play reported, and acknowledges it. Returns what it was. */
const accept = async (purchase: Purchase): Promise<"purchased" | "pending" | "other"> => {
  if (purchase.productId !== unlockProductId) return "other";
  if (purchase.purchaseState === "purchased") {
    entitlement.setPlay({ purchased: true, pending: false });
    if (!isAcknowledged(purchase)) {
      // A failure here is retried by the next refresh; the purchase still counts.
      await finishTransaction({ purchase, isConsumable: false }).catch(() => {});
    }
    return "purchased";
  }
  if (purchase.purchaseState === "pending") {
    entitlement.setPlay({ purchased: entitlement.owns(), pending: true });
    return "pending";
  }
  return "other";
};

const listen = () => {
  if (listening) return;
  listening = true;
  purchaseUpdatedListener((purchase) => {
    void accept(purchase).then((outcome) => {
      waiting?.(outcome === "purchased" ? "bought" : outcome === "pending" ? "pending" : "failed");
      waiting = null;
    });
  });
  purchaseErrorListener((error) => {
    const result: BuyResult =
      error.code === ErrorCode.UserCancelled
        ? "cancelled"
        : error.code === ErrorCode.ItemUnavailable
          ? "no-product"
          : error.code === ErrorCode.AlreadyOwned
            ? "already-owned"
            : error.code === ErrorCode.BillingUnavailable ||
                error.code === ErrorCode.ServiceDisconnected ||
                error.code === ErrorCode.FeatureNotSupported ||
                error.code === ErrorCode.NetworkError
              ? "unavailable"
              : "failed";
    waiting?.(result);
    waiting = null;
  });
};

/** Connects to Google Play once; `false` when there is none to connect to. */
const connect = (): Promise<boolean> => {
  connecting ??= (async () => {
    try {
      const ready = await initConnection();
      if (ready) listen();
      return Boolean(ready);
    } catch {
      return false;
    }
  })().then((ready) => {
    // A failed attempt is not remembered: Play may be there the next time.
    if (!ready) connecting = null;
    return ready;
  });
  return connecting;
};

export const billing = {
  /** What Play shows for the unlock, in the buyer's currency. */
  price: async (): Promise<PriceResult> => {
    if (!(await connect())) return { status: "unavailable" };
    try {
      const products = await fetchProducts({ skus: [unlockProductId], type: "in-app" });
      const product = (products ?? []).find((entry) => entry.id === unlockProductId);
      return product ? { status: "ok", price: product.displayPrice } : { status: "no-product" };
    } catch {
      return { status: "unavailable" };
    }
  },

  /** Opens Play's own purchase sheet. The result arrives through Play's listeners. */
  buy: async (): Promise<BuyResult> => {
    if (!(await connect())) return "unavailable";
    return new Promise<BuyResult>((resolve) => {
      waiting = resolve;
      requestPurchase({ request: { google: { skus: [unlockProductId] } }, type: "in-app" }).catch(
        () => {
          // The error listener answers for Play's own refusals; this is a failure to start.
          if (waiting === resolve) {
            waiting = null;
            resolve("failed");
          }
        },
      );
    });
  },

  /**
   * Asks Play what this Google account owns and makes the cache say the same:
   * a purchase found is acknowledged and counted, a pending one is shown as
   * pending, and no purchase at all, when Play did answer, takes the unlock back.
   */
  refresh: async (): Promise<"checked" | "unavailable"> => {
    if (!(await connect())) return "unavailable";
    let purchases: Purchase[];
    try {
      purchases = await getAvailablePurchases();
    } catch {
      return "unavailable";
    }
    const ours = mine(purchases);
    let purchased = false;
    let pending = false;
    for (const purchase of ours) {
      const outcome = await accept(purchase);
      if (outcome === "purchased") purchased = true;
      if (outcome === "pending") pending = true;
    }
    entitlement.setPlay({ purchased, pending: pending && !purchased });
    return "checked";
  },

  /** "I already paid": the same check, asked for, and what it found. */
  restore: async (): Promise<RestoreResult> => {
    const checked = await billing.refresh();
    if (checked === "unavailable") return "unavailable";
    return entitlement.owns() ? "restored" : "nothing";
  },

  close: async () => {
    connecting = null;
    await endConnection().catch(() => {});
  },
};

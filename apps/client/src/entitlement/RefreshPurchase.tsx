/**
 * On the parent side, once a grown-up has entered the PIN: ask Google Play what
 * this account owns, at most every six hours, so a refund or a restore on
 * another phone is noticed. Offline it does nothing and the cached answer
 * stands. A child's device never mounts this.
 */
import { useEffect } from "react";
import { billing } from "./billing.ts";
import { entitlement } from "./entitlement.ts";

const everyMs = 6 * 3_600_000;

export function RefreshPurchase() {
  useEffect(() => {
    const last = entitlement.snapshot().checkedAt;
    if (last === null || Date.now() - last > everyMs) void billing.refresh();
  }, []);
  return null;
}

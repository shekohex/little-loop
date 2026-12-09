/**
 * On the parent side, once a grown-up has entered the PIN: ask Google Play what
 * this account owns, at most every six hours, so a refund or a restore on
 * another phone is noticed. Offline it does nothing and the cached answer
 * stands. A child's device never mounts this.
 *
 * In Self-hosted it also keeps the server household's unlock in step with this
 * phone, whenever the parent side opens and whenever this phone's own purchase
 * changes (`household.ts`): that is how a second parent is unlocked, and how a
 * refund on the buyer's phone is taken back.
 */
import { useEffect } from "react";
import { useAccount } from "../account/AccountProvider.tsx";
import { useBackend } from "../backend/BackendProvider.tsx";
import { billing } from "./billing.ts";
import { entitlement, useEntitlement } from "./entitlement.ts";
import { syncHouseholdUnlock } from "./household.ts";

const everyMs = 6 * 3_600_000;

export function RefreshPurchase() {
  const backend = useBackend();
  const { account } = useAccount();
  const { purchased } = useEntitlement();
  const householdId = account.status === "member" ? account.member.householdId : null;

  useEffect(() => {
    const last = entitlement.snapshot().checkedAt;
    if (last === null || Date.now() - last > everyMs) void billing.refresh();
  }, []);

  // `purchased` is a dependency on purpose: buying, restoring or a refund runs it again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above.
  useEffect(() => {
    if (householdId) void syncHouseholdUnlock(backend, householdId);
  }, [backend, householdId, purchased]);
  return null;
}

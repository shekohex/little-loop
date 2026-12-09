/**
 * Self-hosted, store build: keeps the household's unlock in step with the server, so a
 * second parent in the same household does not have to buy again.
 *
 * The server keeps a yes per parent (never a purchase token or billing identifier; see
 * docs/decisions.md). This phone:
 *
 * - says yes when Google Play says it owns the unlock (`entitlement.owns()`);
 * - takes its own yes back when it no longer does (a refund), the next time it syncs.
 *   That never deletes anything: it only stops the free limits being lifted;
 * - reads the other parents' word (`others`) into the cached state, so the limits
 *   are lifted here too, and offline the cached answer stands.
 *
 * A server that does not answer changes nothing.
 */
import type { Backend } from "../backend/types.ts";
import { entitlement } from "./entitlement.ts";

let syncing: Promise<void> | null = null;
let again = false;

const run = async (backend: Backend, householdId: string) => {
  const unlock = backend.household.unlock;
  if (!unlock) return;
  try {
    let said = await unlock.read(householdId);
    const owns = entitlement.owns();
    // Taking the word back needs Google Play to have answered on this install: a
    // fresh install has not asked yet, and must not mistake that for a refund.
    const takeBack = said.mine && !owns && entitlement.snapshot().checkedAt !== null;
    if ((owns && !said.mine) || takeBack) said = await unlock.save(householdId, owns);
    entitlement.setHousehold(said.others);
  } catch {
    // Offline or the server is away: the cached answer stands.
  }
};

/**
 * Two screens asking at once share one round trip. A change that arrives while it is
 * running (a purchase finishing) gets another pass, so it is never missed.
 */
export const syncHouseholdUnlock = (backend: Backend, householdId: string) => {
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = (async () => {
    do {
      again = false;
      await run(backend, householdId);
    } while (again);
  })().finally(() => {
    syncing = null;
  });
  return syncing;
};

/** Only for what a limit refusal is about to say: has another parent unlocked it since? */
export const unlockedByHousehold = async (backend: Backend, householdId: string) => {
  await syncHouseholdUnlock(backend, householdId);
  return entitlement.unlocked();
};

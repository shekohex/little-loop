/** The full build has no limits, so there is nothing to keep in step. */
import type { Backend } from "../backend/types.ts";

export const syncHouseholdUnlock = async (_backend: Backend, _householdId: string) => {};
export const unlockedByHousehold = async (_backend: Backend, _householdId: string) => true;

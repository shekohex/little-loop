import type { Backend } from "../backend/types.ts";

/** The full build has no limits: the backend is used as it is. */
export const withFreeTier = (backend: Backend): Backend => backend;

export const videoRoom = async (
  _backend: Backend,
  _householdId: string,
  _wanted = 1,
): Promise<number> => Number.POSITIVE_INFINITY;

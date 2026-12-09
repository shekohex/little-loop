/** Web: nothing can listen on the home network from a page. */
import type { LanHost } from "./types.ts";

export const lanHost: LanHost | null = null;
export type { HostSnapshot, HostText, LanHost, Offer } from "./types.ts";

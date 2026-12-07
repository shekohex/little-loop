import type { DevAuth } from "./types.ts";

/**
 * What `#dev-auth` resolves to unless the Worker is built for the `dev` stage:
 * nothing. See `worker.ts` for the one place that swaps it.
 */
export const devAuth = null as DevAuth | null;

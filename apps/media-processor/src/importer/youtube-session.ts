/**
 * Proof-of-origin tokens from a BgUtils token server the operator may run beside
 * us (`YT_SESSION_ENABLED`). It is on a private network of its own and is not
 * reached through the importer's guard: its address is the operator's, not a
 * link's.
 */
import { importError } from "./errors.ts";

export type Tokens = (binding: string) => Promise<string>;

export const tokenServer =
  (server: string): Tokens =>
  async (binding) => {
    const response = await fetch(`${server}/get_pot`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content_binding: binding }),
      signal: AbortSignal.timeout(60_000),
    });
    const answer = (await response.json().catch(() => ({}))) as { poToken?: unknown };
    if (typeof answer.poToken !== "string") {
      throw importError("provider", `token server answered ${response.status}`);
    }
    return answer.poToken;
  };

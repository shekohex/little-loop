/** "Copy my library": moving what one place holds to the other. Nothing is deleted from the source. */
import type { Backend } from "../backend/types.ts";

/** `to-server`: this device's library goes to the server. `to-device`: the server's published library comes here. */
export type CopyDirection = "to-server" | "to-device";

export interface CopyContext {
  /** The server's backend: the one the app is running on while signed in to it. */
  readonly remote: Backend;
  readonly origin: string;
  /** The server-side household the library goes to or comes from. */
  readonly householdId: string;
}

export type CopyPhase = "idle" | "preparing" | "running" | "stopped" | "done" | "failed";

export interface CopyProgress {
  readonly direction: CopyDirection;
  readonly phase: CopyPhase;
  /** Videos in this copy, and how many are finished, failed or waiting on the server to prepare them. */
  readonly total: number;
  readonly done: number;
  readonly failed: number;
  readonly waiting: number;
  /** The video in flight, with bytes so far. */
  readonly current: { readonly name: string; readonly sent: number; readonly size: number } | null;
  /** Why it stopped, as a short code the screen has words for. */
  readonly problem: "unreachable" | "refused" | "no-library" | "full" | null;
}

export interface CopySummary {
  /** Videos that could be copied now. */
  readonly eligible: number;
  /** Already copied by an earlier run. */
  readonly copied: number;
  /** Left to copy: what a resume or a second copy would do. */
  readonly pending: number;
  /** An earlier run stopped before it finished. */
  readonly interrupted: boolean;
}

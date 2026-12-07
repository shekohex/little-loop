/** What the processor and the server say to each other, and nothing else. */

export type JobKind = "ingest" | "thumbnail";

export interface Job {
  readonly kind: JobKind;
  readonly householdId: string;
  readonly videoId: string;
  /** Proof that this processor still owns the job. */
  readonly lease: string;
  readonly sourceBytes: number;
  readonly limits: { readonly maxBytes: number; readonly maxDurationSeconds: number };
}

export type Failure =
  | "unsupported-format"
  | "damaged"
  | "no-video"
  | "too-large"
  | "too-long"
  | "timeout"
  | "storage"
  | "internal";

export interface VideoResult {
  readonly durationMs: number;
  readonly width: number;
  readonly height: number;
  readonly videoCodec: string;
  readonly audioCodec: string | null;
}

/** What a task's own process writes to `result.json`. */
export type TaskResult =
  | {
      readonly ok: true;
      /** Files in the work directory to store, by output name. */
      readonly outputs: ReadonlyArray<"video.mp4" | "thumbnail.jpg">;
      readonly video?: VideoResult;
      readonly note: string;
    }
  | { readonly ok: false; readonly failure: Failure; readonly detail: string };

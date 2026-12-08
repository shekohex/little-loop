/**
 * What the processor's parts say to each other, and nothing else: the server to
 * the coordinator, and the coordinator to the decoder.
 */

export type JobKind = "ingest" | "thumbnail" | "probe" | "download" | "sprites";

export interface Limits {
  readonly maxBytes: number;
  readonly maxDurationSeconds: number;
  /** For going out to a site: start to end. */
  readonly wallSeconds: number;
}

export interface Job {
  readonly kind: JobKind;
  readonly householdId: string;
  readonly videoId: string;
  /** Opens this job's source and outputs, and nothing else. */
  readonly token: string;
  readonly sourceBytes: number;
  readonly limits: Limits;
  readonly link: { readonly source: string; readonly ref: string } | null;
  /** The dashboard's importer settings, for a job that goes out to a site. */
  readonly settings: JobSettings | null;
}

/** What the coordinator tells the server about itself, for the dashboard. */
export interface Status {
  /** The disk it works on, which on one host is also where the media is. */
  readonly disk: { readonly freeBytes: number; readonly totalBytes: number } | null;
  readonly decoder: boolean;
  readonly tokenServer: boolean;
  /** Which settings the deploy provided; never their values. */
  readonly deployCookies: ReadonlyArray<string>;
  readonly deployProxy: boolean;
}

export interface JobSettings {
  readonly cookie: { readonly value: string; readonly version: number } | null;
  readonly proxy: string | null;
  readonly youtubeTokens: boolean;
}

/**
 * What the decoder can be asked to do, each kind in a lane of its own so that a
 * long video never holds up the others:
 *
 * - `video`, `image`: turn an input into what devices can show;
 * - `mux`: put a downloaded picture and sound into one MP4;
 * - `script`: run a piece of a site's script, which only here is harmless;
 * - `pack`: open a sprite pack's zip and re-encode its pictures.
 */
export const lanes = ["video", "image", "mux", "script", "pack"] as const;
export type Lane = (typeof lanes)[number];

export interface Task {
  readonly id: string;
  /** Opens this task's inputs and outputs on the hand-over socket. */
  readonly token: string;
  readonly kind: Lane;
  /** Names of the files to fetch before starting. */
  readonly inputs: ReadonlyArray<string>;
  readonly limits: Pick<Limits, "maxBytes" | "maxDurationSeconds">;
}

export type OutputName =
  | "video.mp4"
  | "thumbnail.jpg"
  | "muxed.mp4"
  | "answer.json"
  | `atlas-${number}.webp`;
export const outputNames: ReadonlyArray<OutputName> = [
  "video.mp4",
  "thumbnail.jpg",
  "muxed.mp4",
  "answer.json",
  // A sprite pack has at most 32 pictures.
  ...Array.from({ length: 32 }, (_, number) => `atlas-${number}.webp` as const),
];

export const failures = [
  "unsupported-format",
  "damaged",
  "no-video",
  "too-large",
  "too-long",
  "timeout",
  "storage",
  "internal",
] as const;
export type Failure = (typeof failures)[number];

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
      readonly outputs: ReadonlyArray<OutputName>;
      readonly video?: VideoResult;
      readonly note: string;
    }
  | { readonly ok: false; readonly failure: Failure; readonly detail: string };

export const handoffSocket = "/handoff/coordinator.sock";

/** Wall-clock limit for one task in the decoder. */
export const taskSeconds: Record<Lane, number> = {
  video: 30 * 60,
  image: 60,
  mux: 10 * 60,
  script: 30,
  pack: 5 * 60,
};

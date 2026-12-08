import * as Data from "effect/Data";

/** The categories the server records and a parent is told. */
export type ImportFailure =
  | "unsupported-link"
  | "unsafe-link"
  | "unavailable"
  | "private"
  | "age-restricted"
  | "region-blocked"
  | "no-video"
  | "provider"
  | "network"
  | "timeout"
  | "too-large"
  | "too-long"
  | "format"
  | "storage"
  | "internal";

/** `detail` is for logs: it never carries a query string or a token. */
export class ImportError extends Data.TaggedError("ImportError")<{
  readonly failure: ImportFailure;
  readonly detail: string;
  /** Trying again may work. */
  readonly retry: boolean;
}> {}

/** A site that refuses us today often does not tomorrow. */
const passing: ReadonlyArray<ImportFailure> = [
  "provider",
  "network",
  "timeout",
  "storage",
  "internal",
];

export const importError = (failure: ImportFailure, detail: string, retry?: boolean) =>
  new ImportError({ failure, detail, retry: retry ?? passing.includes(failure) });

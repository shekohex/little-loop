export interface NewVersion {
  /** A newer version is here and only needs the app started again. */
  readonly ready: boolean;
  readonly apply: () => void;
}

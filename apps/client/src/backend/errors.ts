/** What a backend said, when it said no. */
export interface Refusal {
  readonly reason?: string;
  readonly albums?: ReadonlyArray<{ key: string; labels: Record<string, string> }>;
}

/** A backend answered, and the answer was no. `status` follows HTTP's meanings in every mode. */
export class ApiError extends Error {
  readonly status: number;
  readonly refusal: Refusal;

  constructor(status: number, refusal: Refusal = {}) {
    super(`The server answered ${status}`);
    this.status = status;
    this.refusal = refusal;
  }
}

/** The send had already become a video when it was cancelled. */
export const alreadyAdded = "already-added";

export const isAlreadyAdded = (error: unknown) =>
  error instanceof ApiError && error.refusal.reason === alreadyAdded;

/** A child's device runs an older app that has no such thing yet (LAN only). */
export const deviceOutdated = "device-outdated";

export const isDeviceOutdated = (error: unknown) =>
  error instanceof ApiError && error.refusal.reason === deviceOutdated;

/** The active backend cannot do this yet. Screens should have hidden it by capability. */
export class NotImplementedError extends Error {
  readonly backend: string;
  readonly feature: string;

  constructor(backend: string, feature: string) {
    super(`The ${backend} backend does not implement ${feature}`);
    this.name = "NotImplementedError";
    this.backend = backend;
    this.feature = feature;
  }
}

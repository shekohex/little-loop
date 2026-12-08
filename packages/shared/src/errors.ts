import { Schema } from "effect";

/** No valid session, or the account is no longer on the allowlist. */
export class Unauthorized extends Schema.TaggedError<Unauthorized>()(
  "Unauthorized",
  {},
  { httpApiStatus: 401 },
) {}

/** Signed in, but not allowed to touch this resource. */
export class Forbidden extends Schema.TaggedError<Forbidden>()(
  "Forbidden",
  {},
  { httpApiStatus: 403 },
) {}

export class NotFound extends Schema.TaggedError<NotFound>()(
  "NotFound",
  {},
  { httpApiStatus: 404 },
) {}

/** The video or album is not in a state that allows this. */
export class Conflict extends Schema.TaggedError<Conflict>()(
  "Conflict",
  { reason: Schema.Literals(["not-ready", "order-mismatch", "incomplete", "title-required"]) },
  { httpApiStatus: 409 },
) {}

/** The file was refused. Nothing is kept. */
export class UploadRejected extends Schema.TaggedError<UploadRejected>()(
  "UploadRejected",
  { reason: Schema.Literals(["unsupported-format", "too-large", "damaged", "storage"]) },
  { httpApiStatus: 422 },
) {}

/**
 * Deleting a video from the server cannot be undone, so it must be asked for
 * explicitly. The answer names the albums the video would disappear from.
 */
export class ConfirmationRequired extends Schema.TaggedError<ConfirmationRequired>()(
  "ConfirmationRequired",
  {
    albums: Schema.Array(
      Schema.Struct({ key: Schema.String, labels: Schema.Record(Schema.String, Schema.String) }),
    ),
  },
  { httpApiStatus: 409 },
) {}

/** Wrong, expired or already used: which of these is not said. */
export class PairingRejected extends Schema.TaggedError<PairingRejected>()(
  "PairingRejected",
  {},
  { httpApiStatus: 404 },
) {}

export class TooManyAttempts extends Schema.TaggedError<TooManyAttempts>()(
  "TooManyAttempts",
  {},
  { httpApiStatus: 429 },
) {}

/** The household has enough imports going; one has to finish first. */
export class TooManyImports extends Schema.TaggedError<TooManyImports>()(
  "TooManyImports",
  { reason: Schema.Literals(["busy", "too-many-checks"]) },
  { httpApiStatus: 429 },
) {}

/**
 * There is no space for more: this household's library is full, or the server's
 * disk is nearly so, or the server does not yet know how full its disk is.
 */
export class NoRoom extends Schema.TaggedError<NoRoom>()(
  "NoRoom",
  { reason: Schema.Literals(["library-full", "disk-full", "disk-unknown"]) },
  { httpApiStatus: 507 },
) {}

/** The household has enough on the way; some of it has to finish first. */
export class TooManyUploads extends Schema.TaggedError<TooManyUploads>()(
  "TooManyUploads",
  { reason: Schema.Literals(["uploads-busy", "jobs-busy"]) },
  { httpApiStatus: 429 },
) {}

/** The administrator asked for something the server will not do. */
export class AdminRefused extends Schema.TaggedError<AdminRefused>()(
  "AdminRefused",
  {
    reason: Schema.Literals([
      "invalid-email",
      "already-listed",
      /** The role or the account comes from `ADMIN_EMAILS`. */
      "managed-by-env",
      /** Nobody locks themselves out from here. */
      "own-account",
      "not-retryable",
      "not-ready",
      /** The library or the disk has no space for it. */
      "no-room",
      /** A slot still shows it. */
      "in-use",
    ]),
  },
  { httpApiStatus: 409 },
) {}

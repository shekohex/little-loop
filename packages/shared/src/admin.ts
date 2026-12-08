/**
 * What the server administrator sees and can do. Nothing here carries a secret
 * back: importer settings say only whether they are set.
 */
import { Schema } from "effect";
import { AdminSource, AlbumSummary, ChildProfile, Import, ImportSource, Video } from "./domain.ts";
import { cookieSites } from "./importing.ts";

/**
 * - `invited`: approved, and has never signed in
 * - `active`: approved and has signed in
 * - `suspended`: refused until reactivated
 */
export const AdultStatus = Schema.Literals(["invited", "active", "suspended"]);
export type AdultStatus = typeof AdultStatus.Type;

export const AdminUser = Schema.Struct({
  email: Schema.String,
  status: AdultStatus,
  isServerAdmin: Schema.Boolean,
  /** `env` grants come from `ADMIN_EMAILS` and cannot be changed here. */
  adminSources: Schema.Array(AdminSource),
  householdId: Schema.NullOr(Schema.String),
  addedAt: Schema.Number,
  lastActiveAt: Schema.NullOr(Schema.Number),
  /** Sign-ins that are still good. */
  sessions: Schema.Number,
});
export type AdminUser = typeof AdminUser.Type;

export const AdminHousehold = Schema.Struct({
  id: Schema.String,
  /** The administrator's label. Parents are never asked for one. */
  name: Schema.NullOr(Schema.String),
  createdAt: Schema.Number,
  parents: Schema.Array(Schema.Struct({ email: Schema.String, status: AdultStatus })),
  child: Schema.NullOr(ChildProfile),
  videos: Schema.Number,
  published: Schema.Number,
  albums: Schema.Number,
  storageBytes: Schema.Number,
  /** What uploads and imports on the way have set aside. */
  reservedBytes: Schema.Number,
  quotaBytes: Schema.Number,
  /** Set for this household, rather than the server's usual one. */
  customQuota: Schema.Boolean,
  devices: Schema.Number,
});
export type AdminHousehold = typeof AdminHousehold.Type;

export const AdminVideo = Schema.Struct({
  ...Video.fields,
  /** The site it was imported from, or `null` for an uploaded file. */
  source: Schema.NullOr(ImportSource),
});
export type AdminVideo = typeof AdminVideo.Type;

export const AdminLibrary = Schema.Struct({
  household: AdminHousehold,
  albums: Schema.Array(AlbumSummary),
  videos: Schema.Array(AdminVideo),
});
export type AdminLibrary = typeof AdminLibrary.Type;

export const AdminImport = Schema.Struct({
  ...Import.fields,
  householdId: Schema.String,
  /** Which way of asking the site worked. */
  provider: Schema.NullOr(Schema.String),
  /** The technical reason, with addresses cut down. */
  detail: Schema.NullOr(Schema.String),
  retries: Schema.Number,
  /** The parents removed it from their list, or deleted its video. */
  dismissed: Schema.Boolean,
  canCancel: Schema.Boolean,
});
export type AdminImport = typeof AdminImport.Type;

export const ImportAttempt = Schema.Struct({
  number: Schema.Number,
  kind: Schema.Literals(["probe", "download", "ingest"]),
  startedAt: Schema.Number,
  endedAt: Schema.NullOr(Schema.Number),
  outcome: Schema.Literals(["running", "ok", "failed", "stopped"]),
  failure: Schema.NullOr(Schema.String),
  provider: Schema.NullOr(Schema.String),
  detail: Schema.NullOr(Schema.String),
});
export type ImportAttempt = typeof ImportAttempt.Type;

export const AdminImportDetail = Schema.Struct({
  entry: AdminImport,
  attempts: Schema.Array(ImportAttempt),
});
export type AdminImportDetail = typeof AdminImportDetail.Type;

export const AdminImportPage = Schema.Struct({
  /** Most recently changed first. */
  entries: Schema.Array(AdminImport),
  /** Pass as `before` for older ones, or `null` at the end. */
  next: Schema.NullOr(Schema.String),
});
export type AdminImportPage = typeof AdminImportPage.Type;

/** `null` where the media processor has not reported. */
export const Disk = Schema.Struct({ freeBytes: Schema.Number, totalBytes: Schema.Number });
export type Disk = typeof Disk.Type;

export const AuditEntry = Schema.Struct({
  id: Schema.Number,
  /** The administrator's email, or `ADMIN_EMAILS` for the operator's setting. */
  actor: Schema.String,
  action: Schema.String,
  target: Schema.String,
  detail: Schema.NullOr(Schema.String),
  at: Schema.Number,
});
export type AuditEntry = typeof AuditEntry.Type;

export const AuditPage = Schema.Struct({
  /** Newest first. */
  entries: Schema.Array(AuditEntry),
  /** Pass as `before` for older ones, or `null` at the end. */
  next: Schema.NullOr(Schema.Number),
  /** Everyone and everything there is to filter by. */
  actors: Schema.Array(Schema.String),
  actions: Schema.Array(Schema.String),
});
export type AuditPage = typeof AuditPage.Type;

export const AdminOverview = Schema.Struct({
  health: Schema.Struct({
    storage: Schema.Boolean,
    /** The importer and processor asked the server for work recently. */
    processor: Schema.Boolean,
    /** The sandbox that opens files is connected to the processor. */
    decoder: Schema.Boolean,
    processorSeenAt: Schema.NullOr(Schema.Number),
    version: Schema.String,
  }),
  users: Schema.Struct({
    active: Schema.Number,
    invited: Schema.Number,
    suspended: Schema.Number,
  }),
  households: Schema.Number,
  videos: Schema.Struct({
    published: Schema.Number,
    draft: Schema.Number,
    hidden: Schema.Number,
    processing: Schema.Number,
    failed: Schema.Number,
  }),
  mediaBytes: Schema.Number,
  disk: Schema.NullOr(Disk),
  imports: Schema.Struct({
    periodDays: Schema.Number,
    succeeded: Schema.Number,
    failed: Schema.Number,
    /** Waiting for the processor. */
    queued: Schema.Number,
    running: Schema.Number,
  }),
  recentFailures: Schema.Array(AdminImport),
  activity: Schema.Array(AuditEntry),
});
export type AdminOverview = typeof AdminOverview.Type;

export const AdminStorage = Schema.Struct({
  disk: Schema.NullOr(Disk),
  /** Everything in the media bucket. */
  totalBytes: Schema.Number,
  households: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.NullOr(Schema.String),
      parents: Schema.Array(Schema.String),
      /** Library files. */
      videoBytes: Schema.Number,
      /** Files of imports still on their way. */
      stagingBytes: Schema.Number,
    }),
  ),
});
export type AdminStorage = typeof AdminStorage.Type;

/** A stored file that no video or import accounts for. */
export const OrphanObject = Schema.Struct({
  key: Schema.String,
  householdId: Schema.String,
  bytes: Schema.Number,
  storedAt: Schema.Number,
  /** What it was part of: a library video or an import's staging area. */
  area: Schema.Literals(["video", "import", "other"]),
});
export type OrphanObject = typeof OrphanObject.Type;

export const OrphanReport = Schema.Struct({
  objects: Schema.Array(OrphanObject),
  totalBytes: Schema.Number,
  /** Files younger than this are left alone: something may still be writing. */
  graceSeconds: Schema.Number,
});
export type OrphanReport = typeof OrphanReport.Type;

export const CookieSite = Schema.Literals(cookieSites);
export type CookieSite = typeof CookieSite.Type;

/** Whether a secret setting has a value. The value itself never leaves the server. */
export const SecretStatus = Schema.Struct({
  set: Schema.Boolean,
  /** `deploy`: a Docker secret given at deploy time. The dashboard's value wins. */
  from: Schema.NullOr(Schema.Literals(["dashboard", "deploy"])),
  updatedAt: Schema.NullOr(Schema.Number),
  updatedBy: Schema.NullOr(Schema.String),
});
export type SecretStatus = typeof SecretStatus.Type;

export const ImporterSettings = Schema.Struct({
  cookies: Schema.Struct({
    youtube: SecretStatus,
    instagram: SecretStatus,
    facebook: SecretStatus,
  }),
  proxy: SecretStatus,
  tokenServer: Schema.Struct({
    /** `null` until the processor has reported. */
    deployed: Schema.NullOr(Schema.Boolean),
    enabled: Schema.Boolean,
  }),
});
export type ImporterSettings = typeof ImporterSettings.Type;

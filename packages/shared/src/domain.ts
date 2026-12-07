import { Schema } from "effect";
import { avatars, childNameMaxLength } from "./household.ts";

/** Language of the content itself. */
export const ContentLanguage = Schema.Literals(["ar-EG", "en", "neutral"]);
export type ContentLanguage = typeof ContentLanguage.Type;

export const LocalizedText = Schema.Struct({
  "ar-EG": Schema.optional(Schema.String),
  en: Schema.optional(Schema.String),
});
export type LocalizedText = typeof LocalizedText.Type;

export const AlbumArtwork = Schema.Literals(["all-videos", "animals", "numbers", "songs"]);
export type AlbumArtwork = typeof AlbumArtwork.Type;

/** A data-driven learning collection. `key` is stable across renames and locales. */
export const Album = Schema.Struct({
  key: Schema.NonEmptyString,
  labels: LocalizedText,
  artwork: AlbumArtwork,
});
export type Album = typeof Album.Type;

/** A signed-in adult who is currently on the allowlist. */
export const Member = Schema.Struct({
  userId: Schema.String,
  email: Schema.String,
  name: Schema.String,
  /** Runs the server. Grants no access to any household's library. */
  isServerAdmin: Schema.Boolean,
  /** The one household this adult is a parent of, once they have one. */
  householdId: Schema.NullOr(Schema.String),
  /** When this session was created by signing in, in epoch milliseconds. */
  signedInAt: Schema.Number,
  /** Measured on the server, so a wrong device clock cannot stretch it. */
  signInAgeSeconds: Schema.Number,
});
export type Member = typeof Member.Type;

/** A child is never asked for an email address or a date of birth. */
export const ChildProfile = Schema.Struct({
  name: Schema.NullOr(Schema.Trim.check(Schema.isMaxLength(childNameMaxLength))),
  avatar: Schema.Literals(avatars),
});
export type ChildProfile = typeof ChildProfile.Type;

export const Household = Schema.Struct({
  id: Schema.String,
  /** The optional child profile step has been answered, by saving or skipping. */
  childSetupDone: Schema.Boolean,
  child: Schema.NullOr(ChildProfile),
});
export type Household = typeof Household.Type;

/** Where a server admin grant came from. */
export const AdminSource = Schema.Literals(["env", "dashboard"]);
export type AdminSource = typeof AdminSource.Type;

/** An allowlisted email, as the server administrator sees it. */
export const ListedAdult = Schema.Struct({
  email: Schema.String,
  isServerAdmin: Schema.Boolean,
  /** Empty for everyone who is not a server admin. */
  adminSources: Schema.Array(AdminSource),
  householdId: Schema.NullOr(Schema.String),
  status: Schema.Literals(["active", "suspended"]),
});
export type ListedAdult = typeof ListedAdult.Type;

/** One recorded administrative change. */
export const AuditEntry = Schema.Struct({
  /** The administrator's email, or `ADMIN_EMAILS` for the operator's setting. */
  actor: Schema.String,
  action: Schema.String,
  target: Schema.String,
  detail: Schema.NullOr(Schema.String),
  at: Schema.Number,
});
export type AuditEntry = typeof AuditEntry.Type;

export const Health = Schema.Struct({
  status: Schema.Literal("ok"),
});
export type Health = typeof Health.Type;

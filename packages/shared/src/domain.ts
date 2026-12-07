import { Schema } from "effect";

/** UI languages. Independent of the language spoken in a video. */
export const Locale = Schema.Literals(["ar-EG", "en"]);
export type Locale = typeof Locale.Type;

export const defaultLocale: Locale = "ar-EG";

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
  isServerAdmin: Schema.Boolean,
  householdId: Schema.NullOr(Schema.String),
});
export type Member = typeof Member.Type;

export const HouseholdName = Schema.Trim.check(Schema.isNonEmpty(), Schema.isMaxLength(80));

export const LibrarySummary = Schema.Struct({
  householdId: Schema.String,
  name: Schema.String,
  schemaVersion: Schema.Int,
  mediaCount: Schema.Int,
});
export type LibrarySummary = typeof LibrarySummary.Type;

export const Health = Schema.Struct({
  status: Schema.Literal("ok"),
});
export type Health = typeof Health.Type;

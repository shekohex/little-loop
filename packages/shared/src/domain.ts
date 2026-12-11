import { Schema } from "effect";
import { deviceKinds, deviceNameMaxLength, devicePlatforms, pairingCodeDigits } from "./devices.ts";
import { avatars, childNameMaxLength } from "./household.ts";
import { importFailures, importSources, importStates, linkMaxLength } from "./importing.ts";
import {
  albumTitleMaxLength,
  artworkPattern,
  contentLanguages,
  descriptionMaxLength,
  mediaFailures,
  titleMaxLength,
  videoStatuses,
} from "./library.ts";
import { locales } from "./locale.ts";

/** Language of the content itself. */
export const ContentLanguage = Schema.Literals(contentLanguages);
export type ContentLanguage = typeof ContentLanguage.Type;

export const LocalizedText = Schema.Struct({
  "ar-EG": Schema.optional(Schema.String),
  en: Schema.optional(Schema.String),
});
export type LocalizedText = typeof LocalizedText.Type;

export const AlbumArtwork = Schema.String.check(Schema.isPattern(artworkPattern));
export type AlbumArtwork = typeof AlbumArtwork.Type;

/** A data-driven learning collection. `key` is stable across renames and locales. */
export const Album = Schema.Struct({
  key: Schema.NonEmptyString,
  labels: LocalizedText,
  artwork: AlbumArtwork,
});
export type Album = typeof Album.Type;

const text = (max: number) => Schema.Trim.check(Schema.isMaxLength(max));

/** Optional translations. An empty one is the same as none. */
const variants = (max: number) =>
  Schema.Struct({
    "ar-EG": Schema.optional(text(max)),
    en: Schema.optional(text(max)),
  });

export const AlbumLabels = variants(albumTitleMaxLength);
export const AlbumInput = Schema.Struct({ labels: AlbumLabels, artwork: AlbumArtwork });
export type AlbumInput = typeof AlbumInput.Type;

/** An album as its parents see it, empty ones included. */
export const AlbumSummary = Schema.Struct({
  ...Album.fields,
  videoCount: Schema.Number,
  publishedCount: Schema.Number,
});
export type AlbumSummary = typeof AlbumSummary.Type;

export const VideoStatus = Schema.Literals(videoStatuses);
export type VideoStatus = typeof VideoStatus.Type;

export const MediaFailure = Schema.Literals(mediaFailures);
export type MediaFailure = typeof MediaFailure.Type;

/** A video as its parents see it, whatever its status. */
export const Video = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  description: Schema.NullOr(Schema.String),
  titles: LocalizedText,
  descriptions: LocalizedText,
  contentLanguage: ContentLanguage,
  status: VideoStatus,
  failure: Schema.NullOr(MediaFailure),
  /** What the server keeps for this video right now. */
  storedBytes: Schema.Number,
  /** The size of the file the parent chose. */
  sourceBytes: Schema.Number,
  durationMs: Schema.NullOr(Schema.Number),
  width: Schema.NullOr(Schema.Number),
  height: Schema.NullOr(Schema.Number),
  albumKeys: Schema.Array(Schema.String),
  /** Part of the thumbnail's address, so a new picture is a new address. */
  thumbnailVersion: Schema.Number,
  /** The parent chose the picture; otherwise it was taken from the video. */
  customThumbnail: Schema.Boolean,
  createdAt: Schema.Number,
  updatedAt: Schema.Number,
  publishedAt: Schema.NullOr(Schema.Number),
  /**
   * Whether it was sent to be published as soon as it is ready. Present means the
   * backend does that itself, so a draft has been dealt with and is nobody's to
   * publish for it. Absent from a backend that predates it.
   */
  publishWhenReady: Schema.optional(Schema.Boolean),
});
export type Video = typeof Video.Type;

export const VideoDetails = Schema.Struct({
  title: Schema.optional(text(titleMaxLength).check(Schema.isNonEmpty())),
  description: Schema.optional(Schema.NullOr(text(descriptionMaxLength))),
  titles: Schema.optional(variants(titleMaxLength)),
  descriptions: Schema.optional(variants(descriptionMaxLength)),
  contentLanguage: Schema.optional(ContentLanguage),
  albumKeys: Schema.optional(Schema.Array(Schema.String)),
});
export type VideoDetails = typeof VideoDetails.Type;

/**
 * What a file is recognized by: its size and a SHA-256 over three fixed slices
 * of it (the client's `upload/fingerprint.ts`), so a multi-GB video is never
 * read whole just to be told apart.
 */
export const Fingerprint = Schema.String.check(Schema.isPattern(/^v1-\d{1,12}-[0-9a-f]{64}$/));

/** At most this many are asked about at once. */
export const fingerprintsMax = 50;

export const NewUpload = Schema.Struct({
  fileName: Schema.String.check(Schema.isMaxLength(255)),
  size: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  title: Schema.optional(text(titleMaxLength)),
  contentLanguage: ContentLanguage,
  albumKeys: Schema.Array(Schema.String),
  /** Publish it as soon as it is ready, instead of leaving it a draft. */
  publish: Schema.optional(Schema.Boolean),
  /** Kept with the video, to recognize the same file later. */
  fingerprint: Schema.optional(Fingerprint),
});
export type NewUpload = typeof NewUpload.Type;

export const Upload = Schema.Struct({
  videoId: Schema.String,
  size: Schema.Number,
  partBytes: Schema.Number,
  partCount: Schema.Number,
  /** Parts the server already has, so a retry sends only the rest. */
  received: Schema.Array(Schema.Number),
});
export type Upload = typeof Upload.Type;

export const ImportSource = Schema.Literals(importSources);
export type ImportSource = typeof ImportSource.Type;

export const ImportState = Schema.Literals(importStates);
export type ImportState = typeof ImportState.Type;

export const ImportFailure = Schema.Literals(importFailures);
export type ImportFailure = typeof ImportFailure.Type;

export const NewImport = Schema.Struct({
  url: Schema.Trim.check(Schema.isNonEmpty(), Schema.isMaxLength(linkMaxLength)),
});
export type NewImport = typeof NewImport.Type;

/**
 * A link a parent asked for. Whatever the probe did not learn is `null`; nothing
 * is made up. Once it is a `draft`, `id` is also the video's id.
 */
export const Import = Schema.Struct({
  id: Schema.String,
  /** `null` when the link is not on a supported site. */
  source: Schema.NullOr(ImportSource),
  /** The link without its tracking parameters. */
  url: Schema.String,
  state: ImportState,
  failure: Schema.NullOr(ImportFailure),
  title: Schema.NullOr(Schema.String),
  durationMs: Schema.NullOr(Schema.Number),
  /** There is a picture of it at `/api/media/imports/:id`. */
  hasPreview: Schema.Boolean,
  /** How far the download is, from 0 to 1, when the size is known. */
  progress: Schema.NullOr(Schema.Number),
  /** Asking again may help. */
  canRetry: Schema.Boolean,
  createdAt: Schema.Number,
  updatedAt: Schema.Number,
});
export type Import = typeof Import.Type;

export const AlbumDetail = Schema.Struct({
  album: AlbumSummary,
  /** In album order. */
  videos: Schema.Array(Video),
});
export type AlbumDetail = typeof AlbumDetail.Type;

/** Household counts. There is deliberately nothing about what a child watched. */
export const Overview = Schema.Struct({
  published: Schema.Number,
  draft: Schema.Number,
  hidden: Schema.Number,
  processing: Schema.Number,
  failed: Schema.Number,
  albums: Schema.Number,
  storageBytes: Schema.Number,
});
export type Overview = typeof Overview.Type;

export const ChildVideo = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  description: Schema.NullOr(Schema.String),
  titles: LocalizedText,
  descriptions: LocalizedText,
  contentLanguage: ContentLanguage,
  durationMs: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
  mediaUrl: Schema.String,
  thumbnailUrl: Schema.String,
});
export type ChildVideo = typeof ChildVideo.Type;

/** Everything a child may watch: published videos only. */
export const ChildFeed = Schema.Struct({
  /** The whole published library, oldest addition first. */
  allVideos: Schema.Array(ChildVideo),
  /** Only albums with something published in them, videos in album order. */
  albums: Schema.Array(Schema.Struct({ ...Album.fields, videos: Schema.Array(ChildVideo) })),
  /**
   * Every album's key, empty ones too, in the order they were made: which of the
   * parent's albums came first. Absent from a server that predates it.
   */
  albumKeys: Schema.optional(Schema.Array(Schema.String)),
});
export type ChildFeed = typeof ChildFeed.Type;

/** The language of the app's own words. Never that of a video. */
export const UiLocale = Schema.Literals(locales);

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
  /** The UI language this adult chose, if they ever did. */
  locale: Schema.NullOr(UiLocale),
});
export type Member = typeof Member.Type;

/** A child is never asked for an email address or a date of birth. */
export const ChildProfile = Schema.Struct({
  name: Schema.NullOr(Schema.Trim.check(Schema.isMaxLength(childNameMaxLength))),
  avatar: Schema.Literals(avatars),
});
export type ChildProfile = typeof ChildProfile.Type;

/**
 * One child of a household, as the parents and the child's own device see them.
 * `id` is stable. The household's first child keeps the id the one-child
 * server gave them (`child`).
 */
export const Child = Schema.Struct({ id: Schema.String, ...ChildProfile.fields });
export type Child = typeof Child.Type;

/**
 * Which children may watch which album, as `albumKey → childIds`. An album that
 * is absent is for every child. One that is present is only for the children
 * listed, and for nobody once they have all been removed.
 */
export const AlbumAudience = Schema.Record(Schema.String, Schema.Array(Schema.String));
export type AlbumAudience = typeof AlbumAudience.Type;

/**
 * Whether the household has been unlocked by one of its parents' apps (the store
 * build's one-time purchase). Only a yes or a no is kept: never a purchase
 * token, an order id or anything else that names a purchase. `mine` is this
 * parent's own app having said so, which is the only one that may take it back;
 * `others` is any other parent's.
 */
export const HouseholdEntitlement = Schema.Struct({
  unlocked: Schema.Boolean,
  mine: Schema.Boolean,
  others: Schema.Boolean,
});
export type HouseholdEntitlement = typeof HouseholdEntitlement.Type;

export const Household = Schema.Struct({
  id: Schema.String,
  /** The optional child profile step has been answered, by saving or skipping. */
  childSetupDone: Schema.Boolean,
  /** The household's first child. The rest are listed by `children`. */
  child: Schema.NullOr(ChildProfile),
});
export type Household = typeof Household.Type;

/** Where a server admin grant came from. */
export const AdminSource = Schema.Literals(["env", "dashboard"]);
export type AdminSource = typeof AdminSource.Type;

export const DevicePlatformName = Schema.Literals(devicePlatforms);
export const DeviceKind = Schema.Literals(deviceKinds);
export const DeviceName = Schema.Trim.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(deviceNameMaxLength),
);

/** A device that can watch the household's published videos. */
export const Device = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  platform: DevicePlatformName,
  kind: DeviceKind,
  /** The one the request came from. */
  current: Schema.Boolean,
  pairedAt: Schema.Number,
  lastSeenAt: Schema.Number,
});
export type Device = typeof Device.Type;

/** What a device credential says about itself. */
export const DeviceSession = Schema.Struct({
  deviceId: Schema.String,
  householdId: Schema.String,
  name: Schema.String,
  kind: DeviceKind,
  /** Measured on the server. A PIN is chosen only soon after pairing. */
  pairedSecondsAgo: Schema.Number,
});
export type DeviceSession = typeof DeviceSession.Type;

export const PairingCode = Schema.Struct({
  code: Schema.String,
  expiresInSeconds: Schema.Number,
});
export type PairingCode = typeof PairingCode.Type;

const credentialDelivery = {
  /** `cookie` for browsers, which never see the secret; `token` for Android. */
  credential: Schema.Literals(["cookie", "token"]),
};

export const NewDevice = Schema.Struct({
  name: DeviceName,
  platform: DevicePlatformName,
  ...credentialDelivery,
});
export type NewDevice = typeof NewDevice.Type;

export const PairRequest = Schema.Struct({
  code: Schema.String.check(Schema.isPattern(new RegExp(`^\\d{${pairingCodeDigits}}$`))),
  ...NewDevice.fields,
});
export type PairRequest = typeof PairRequest.Type;

export const IssuedDevice = Schema.Struct({
  session: DeviceSession,
  /** `null` when it went into a cookie instead. */
  token: Schema.NullOr(Schema.String),
});
export type IssuedDevice = typeof IssuedDevice.Type;

export const ServerInfo = Schema.Struct({
  name: Schema.String,
  version: Schema.String,
  apiVersion: Schema.Number,
  /** Google sign-in from the Android app. Absent on servers from before it. */
  appSignIn: Schema.optional(
    Schema.Struct({
      /** `false` when whoever runs the server turned it off. */
      enabled: Schema.Boolean,
      /** The app clients whose ID tokens are taken besides the server's own. */
      googleAudiences: Schema.Array(Schema.String),
    }),
  ),
});
export type ServerInfo = typeof ServerInfo.Type;

export const Health = Schema.Struct({
  status: Schema.Literal("ok"),
});
export type Health = typeof Health.Type;

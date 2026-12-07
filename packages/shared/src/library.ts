/** Dependency-free, like `locale.ts`, so the client can use the values. */

/** The language spoken or written in a video, which is not the UI language. */
export const contentLanguages = ["ar-EG", "en", "neutral"] as const;

/**
 * - `uploading`: parts are still arriving
 * - `processing`: the media processor has not finished with it
 * - `draft`: ready, and only parents can see it
 * - `published`: in the child's feed
 * - `hidden`: approved before, kept out of the child's feed for now
 * - `failed`: it could not be turned into a video; no bytes are kept
 */
export const videoStatuses = [
  "uploading",
  "processing",
  "draft",
  "published",
  "hidden",
  "failed",
] as const;

/** Why a video could not be accepted, in terms a parent can act on. */
export const mediaFailures = [
  "unsupported-format",
  "damaged",
  "no-video",
  "too-large",
  "too-long",
  "timeout",
  "storage",
  "internal",
] as const;

/**
 * Cloudflare's proxy refuses request bodies over about 100 MB, so a file is
 * sent in parts well under that. Every part but the last is exactly this long.
 */
export const uploadPartBytes = 8 * 1024 * 1024;
export const maxUploadBytes = 1024 * 1024 * 1024;
export const maxDurationSeconds = 60 * 60;

/** A thumbnail a parent uploads: a picture, bounded. */
export const maxThumbnailBytes = 5 * 1024 * 1024;
export const thumbnailTypes = ["image/jpeg", "image/png", "image/webp"] as const;

export const videoExtensions = ["mp4", "m4v", "mov", "webm", "mkv", "3gp"] as const;

export const titleMaxLength = 100;
export const descriptionMaxLength = 500;
export const albumTitleMaxLength = 40;

/** Artwork is named, not enumerated: new pictures need no server change. */
export const artworkPattern = /^[a-z0-9][a-z0-9-]{0,39}$/;

export const isVideoFileName = (name: string) => {
  const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return (videoExtensions as ReadonlyArray<string>).includes(extension);
};

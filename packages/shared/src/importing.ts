/** Dependency-free, like `locale.ts`, so the client can use the values. */

/** `direct` exists only on the `dev` stage, for hosts named when it is started. */
export const importSources = ["youtube", "instagram", "facebook", "direct"] as const;

/**
 * - `probing`: the link is being looked at; nothing is downloaded
 * - `ready`: it appears importable and waits for the parent to say so
 * - `queued`: confirmed, waiting for its turn
 * - `downloading`: the video is being fetched
 * - `processing`: the same preparation an uploaded video gets
 * - `draft`: done; the video is in the library, private until published
 * - `failed`: see `failure`
 */
export const importStates = [
  "probing",
  "ready",
  "queued",
  "downloading",
  "processing",
  "draft",
  "failed",
] as const;

/** Why an import stopped, in terms a parent can act on. */
export const importFailures = [
  /** Not a link to a video on a supported site. */
  "unsupported-link",
  /** Not HTTPS, or it points somewhere the server will not go. */
  "unsafe-link",
  /** Removed, never there, or not shown to us for a reason it does not give. */
  "unavailable",
  /** Only its owner, followers or members may see it. */
  "private",
  /** The site shows it to adults who sign in, and to nobody else. */
  "age-restricted",
  /** Not shown where the server is. */
  "region-blocked",
  /** The post has no video in it. */
  "no-video",
  /** The site answered with something we could not use. */
  "provider",
  /** The site could not be reached. */
  "network",
  "timeout",
  "too-large",
  "too-long",
  /** What was downloaded cannot be turned into a video. */
  "format",
  "storage",
  "internal",
  /** The server administrator stopped it. */
  "cancelled",
] as const;

/** Failures that may well go away by themselves. */
export const retryableImportFailures: ReadonlyArray<string> = [
  "unavailable",
  "provider",
  "network",
  "timeout",
  "storage",
  "internal",
  "cancelled",
];

/** The sites the operator may give cookies for. */
export const cookieSites = ["youtube", "instagram", "facebook"] as const;

export const linkMaxLength = 2048;

/**
 * The first web address in what someone pasted or shared. Apps often share a
 * sentence with the link somewhere in it.
 */
export const findLink = (text: string): string => {
  const match = /https?:\/\/[^\s<>"']+/i.exec(text);
  return (match ? match[0].replace(/[).,;!?\]}]+$/, "") : text.trim()).slice(0, linkMaxLength);
};

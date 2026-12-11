/**
 * The contract between a grown-up's phone and a child's device on the home
 * network (LAN mode). Plain types and helpers only: the device that holds the
 * library serves `/v1/...` over mutually pinned TLS, and the routes carry the
 * same shapes as the server's API (`Video`, `AlbumSummary`, `Household`, ...),
 * so the same screens drive either.
 *
 * Routes (all but `pair` need a paired phone's client key):
 *
 *   POST   /v1/pair                     {secret, name, platform}   (one-time secret)
 *   GET    /v1/hello                    -> LanHello
 *   PUT    /v1/entitlement              {unlocked}  (a paired phone: the household is, or no longer is, unlocked)
 *   GET    /v1/household                -> Household
 *   PUT    /v1/household/child          {profile}
 *   GET    /v1/overview                 -> Overview
 *   GET    /v1/videos, /v1/videos/:id
 *   PATCH  /v1/videos/:id               VideoDetails (only the fields to change)
 *   POST   /v1/videos/:id/publish|unpublish|hide
 *   DELETE /v1/videos/:id?confirm=permanent
 *   PUT|DELETE /v1/videos/:id/thumbnail
 *   GET|POST /v1/albums, GET|PUT|DELETE /v1/albums/:key
 *   PUT    /v1/albums/:key/order        {videoIds}
 *   DELETE /v1/albums/:key/videos/:id
 *   GET    /v1/child-feed
 *   POST   /v1/videos/known             {fingerprints} -> the ones the library has
 *   GET|PUT /v1/settings/motion, GET|PUT /v1/settings/viewing
 *   POST   /v1/uploads                  LanUploadStart -> LanUpload
 *   GET|DELETE /v1/uploads/:id
 *   PUT    /v1/uploads/:id/bytes        raw bytes, `X-Offset` = bytes already held
 *   POST   /v1/uploads/:id/complete     -> Video
 *   GET    /v1/media/videos/:id, /v1/media/thumbnails/:id/:version   (ranges)
 */
import type { contentLanguages } from "./library.ts";

type ContentLanguage = (typeof contentLanguages)[number];

export const lanApiVersion = 1;

/** The DNS-SD service type the child device advertises. */
export const lanServiceType = "_littleloop._tcp";

/** What the child device's QR code (and paste fallback) carries. */
export interface PairingOffer {
  readonly v: typeof lanApiVersion;
  /** The child device's id. */
  readonly id: string;
  /** What the device calls itself, for the grown-up's list. */
  readonly name: string;
  /** SHA-256 of the device's public key, base64url. The phone accepts no other key. */
  readonly fp: string;
  /** Where to look first, on the home network. DNS-SD finds it again if these go stale. */
  readonly hosts: ReadonlyArray<string>;
  readonly port: number;
  /** Works once, for ten minutes. */
  readonly secret: string;
}

export interface LanHello {
  readonly apiVersion: number;
  readonly deviceId: string;
  readonly deviceName: string;
  readonly householdId: string | null;
  readonly childSetupDone: boolean;
  /**
   * Whether the household is unlocked (the one-time purchase; see the client's
   * `entitlement`). Only a yes or a no: no purchase token, no account, no billing
   * identifier ever crosses this link. Absent from a device that predates it.
   */
  readonly unlocked?: boolean;
}

export interface LanUploadStart {
  /** Chosen by the phone, so a retry never makes a second one. It becomes the video's id. */
  readonly id: string;
  readonly fileName: string;
  readonly size: number;
  readonly title?: string;
  readonly contentLanguage: ContentLanguage;
  readonly albumKeys: ReadonlyArray<string>;
  /** Publish it once it is ready. A device from before this keeps it a draft. */
  readonly publish?: boolean;
  /** Kept with the video, to recognize the same file later. */
  readonly fingerprint?: string;
}

export interface LanUpload {
  readonly id: string;
  readonly size: number;
  /** Bytes the device already holds: a resumed send starts here. */
  readonly received: number;
  /** The video exists on the device; there is nothing more to send. */
  readonly complete: boolean;
}

/** One session's limit, as the child device keeps it. */
export interface LanViewing {
  readonly limitMinutes: number | null;
  readonly usedMs: number;
}

const prefix = "littleloop-pair:";

const toBase64Url = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (value: string) => {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
};

/** The text of the QR code. The same text can be pasted where a camera is awkward. */
export const encodePairingOffer = (offer: PairingOffer) =>
  prefix + toBase64Url(JSON.stringify(offer));

/** `null` for anything that is not a well-formed offer. Never throws. */
export const decodePairingOffer = (text: string): PairingOffer | null => {
  try {
    const trimmed = text.trim();
    if (!trimmed.startsWith(prefix)) return null;
    const value = JSON.parse(fromBase64Url(trimmed.slice(prefix.length))) as Partial<PairingOffer>;
    const ok =
      value.v === lanApiVersion &&
      typeof value.id === "string" &&
      typeof value.name === "string" &&
      typeof value.fp === "string" &&
      typeof value.secret === "string" &&
      typeof value.port === "number" &&
      Number.isInteger(value.port) &&
      value.port > 0 &&
      value.port < 65536 &&
      Array.isArray(value.hosts) &&
      value.hosts.every((host) => typeof host === "string");
    return ok ? (value as PairingOffer) : null;
  } catch {
    return null;
  }
};

/** A key's fingerprint in groups, for showing to a person to compare. */
export const groupFingerprint = (fingerprint: string, groups = 4, size = 4) =>
  (fingerprint.match(new RegExp(`.{1,${size}}`, "g")) ?? []).slice(0, groups).join(" ");

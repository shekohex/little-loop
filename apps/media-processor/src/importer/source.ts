/**
 * What a site has to answer. Each source is one module: where it may go, and the
 * ways it can be asked for a video, best first. Adding a site means writing one
 * and listing it in `sources.ts`, and teaching the server to recognise its links.
 *
 * No DRM, and nothing private: ways that sign in with an operator's cookies come
 * last and refuse what the site marks as private.
 */
import type * as Effect from "effect/Effect";
import type { Limits } from "../protocol.ts";
import type { ImportError } from "./errors.ts";
import type { Download, Http } from "./net.ts";

/** What there is to download. */
export type Media =
  | { readonly kind: "file"; readonly file: Download; readonly bytes: number | null }
  /** Picture and sound apart, to be put together. */
  | {
      readonly kind: "pair";
      readonly video: Download;
      readonly audio: Download;
      readonly bytes: number | null;
    }
  /** Playlists of segments. `audio` is `null` when the picture's carry it. */
  | {
      readonly kind: "hls";
      readonly video: string;
      readonly audio: string | null;
      readonly headers: Record<string, string>;
      readonly bytes: null;
    };

export interface Found {
  /** `null` when the site does not say. Nothing is made up. */
  readonly title: string | null;
  readonly durationSeconds: number | null;
  readonly thumbnailUrl: string | null;
  readonly canonicalUrl: string;
  readonly media: Media;
}

export interface Step {
  /** The provider: which way of asking this is, for the record. */
  readonly name: string;
  /** `null` when this way has nothing to offer for this video. */
  readonly find: Effect.Effect<Found | null, ImportError>;
}

export interface Plan {
  readonly steps: ReadonlyArray<Step>;
  /** Why it did not work, once every step has been tried. */
  readonly verdict: (failures: ReadonlyArray<ImportError>) => Effect.Effect<ImportError>;
}

export interface Source {
  /** Every host it may contact: pages, interfaces, pictures and files. */
  readonly hosts: ReadonlyArray<string>;
  readonly plan: (ref: string, http: Http, limits: Limits) => Effect.Effect<Plan, ImportError>;
}

export const desktopAgent =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** What a browser sends when someone types an address. */
export const browserHeaders = {
  "user-agent": desktopAgent,
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.8",
  "sec-fetch-dest": "document",
  "sec-fetch-mode": "navigate",
  "sec-fetch-site": "none",
};

// Answers from sites are read as unknown shapes, one step at a time.
export type Json = unknown;

export const at = (value: Json, ...path: ReadonlyArray<string | number>): Json =>
  path.reduce<Json>(
    (current, key) =>
      current !== null && typeof current === "object"
        ? (current as Record<string | number, Json>)[key]
        : undefined,
    value,
  );

export const text = (value: Json) => (typeof value === "string" && value ? value : null);

export const number = (value: Json) => {
  const read = typeof value === "string" ? Number(value) : value;
  return typeof read === "number" && Number.isFinite(read) && read > 0 ? read : null;
};

export const list = (value: Json): ReadonlyArray<Json> => (Array.isArray(value) ? value : []);

export const parse = (value: string): Json => {
  try {
    return JSON.parse(value) as Json;
  } catch {
    return undefined;
  }
};

/** Every object anywhere inside, in the order written. */
export function* objects(value: Json): Generator<Record<string, Json>> {
  if (value === null || typeof value !== "object") return;
  if (!Array.isArray(value)) yield value as Record<string, Json>;
  for (const child of Object.values(value)) yield* objects(child);
}

/** The data a page carries for its own scripts. */
export function* pageData(html: string, containing: string): Generator<Json> {
  for (const match of html.matchAll(
    /<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g,
  )) {
    if (match[1]?.includes(containing)) yield parse(match[1]);
  }
}

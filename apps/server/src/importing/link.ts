/**
 * What a pasted link is, decided before anything is looked up. Only a video on
 * a supported site goes any further, and only the parts that name it are kept.
 */
import type { ImportSource } from "@littleloop/shared";

export type Link =
  | {
      readonly ok: true;
      readonly source: ImportSource;
      readonly ref: string;
      readonly url: string;
    }
  | {
      readonly ok: false;
      readonly failure: "unsupported-link" | "unsafe-link";
      readonly url: string;
    };

const word = /^[\w-]+$/;

interface Site {
  readonly source: Exclude<ImportSource, "direct">;
  readonly hosts: ReadonlyArray<string>;
  /** The video's name and its link, or `null` if this page is not a video. */
  readonly read: (url: URL, parts: ReadonlyArray<string>) => { ref: string; url: string } | null;
}

const youtube: Site = {
  source: "youtube",
  hosts: ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"],
  read: (url, parts) => {
    const short = url.hostname === "youtu.be";
    const [first = "", second = ""] = parts;
    const id = short
      ? first
      : first === "watch"
        ? (url.searchParams.get("v") ?? "")
        : ["shorts", "live", "embed"].includes(first)
          ? second
          : "";
    if (!/^[\w-]{11}$/.test(id)) return null;
    const shorts = !short && first === "shorts";
    return {
      ref: id,
      url: shorts
        ? `https://www.youtube.com/shorts/${id}`
        : `https://www.youtube.com/watch?v=${id}`,
    };
  },
};

const instagram: Site = {
  source: "instagram",
  hosts: ["instagram.com", "www.instagram.com"],
  read: (_, parts) => {
    // A link shared from the app, which redirects to the post.
    if (parts[0] === "share") {
      const path = parts.slice(0, 3);
      return path.length > 1 && path.every((part) => word.test(part))
        ? { ref: path.join("/"), url: `https://www.instagram.com/${path.join("/")}/` }
        : null;
    }
    // `/reel/CODE`, `/p/CODE`, and the same under a user's name.
    const at = parts.findIndex((part) => ["reel", "reels", "p", "tv"].includes(part));
    const code = parts[at + 1] ?? "";
    if (at < 0 || at > 1 || !/^[\w-]{5,40}$/.test(code)) return null;
    const kind = parts[at] === "p" ? "p" : "reel";
    return { ref: code, url: `https://www.instagram.com/${kind}/${code}/` };
  },
};

const facebook: Site = {
  source: "facebook",
  hosts: ["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "fb.watch"],
  read: (url, parts) => {
    const [first = "", second = "", third = ""] = parts;
    if (url.hostname === "fb.watch") {
      return word.test(first) ? { ref: `watch/${first}`, url: `https://fb.watch/${first}/` } : null;
    }
    if (first === "share" && ["r", "v"].includes(second) && word.test(third)) {
      return {
        ref: `share/${second}/${third}`,
        url: `https://www.facebook.com/share/${second}/${third}/`,
      };
    }
    const videos = parts.indexOf("videos");
    const id =
      first === "reel"
        ? second
        : first === "watch"
          ? (url.searchParams.get("v") ?? "")
          : videos > 0
            ? (parts.at(-1) ?? "")
            : "";
    if (!/^\d{5,25}$/.test(id)) return null;
    return { ref: id, url: `https://www.facebook.com/reel/${id}` };
  },
};

const sites: ReadonlyArray<Site> = [youtube, instagram, facebook];

/** Names that only ever mean this machine or this network. */
const internal = (host: string) =>
  host === "localhost" ||
  !host.includes(".") ||
  [".localhost", ".local", ".internal", ".home.arpa"].some((suffix) => host.endsWith(suffix));

/** `URL` writes every spelling of an IPv4 address as four numbers. */
const isAddress = (host: string) => host.startsWith("[") || /^\d+\.\d+\.\d+\.\d+$/.test(host);

/** An address with nothing in it that could be a password or a token. */
export const redact = (value: string) => {
  const url = URL.parse(value);
  return url ? `${url.protocol}//${url.host}${url.pathname}`.slice(0, 200) : "";
};

/** A site's own address for a video: only the part that names it survives. */
export const canonical = (value: string) => {
  const url = URL.parse(value);
  const id = url?.searchParams.get("v");
  return url ? `${redact(value)}${id ? `?v=${encodeURIComponent(id)}` : ""}` : "";
};

/** Free text, such as an error message, with every address in it redacted. */
export const scrub = (text: string) =>
  text.replace(/https?:\/\/[^\s"'<>]+/gi, (value) => redact(value)).slice(0, 300);

export const readLink = (input: string, devHosts: ReadonlyArray<string>): Link => {
  const url = URL.parse(input);
  if (!url) return { ok: false, failure: "unsupported-link", url: "" };
  const unsafe = { ok: false, failure: "unsafe-link", url: redact(input) } as const;
  const host = url.hostname.replace(/\.$/, "");
  if (url.protocol !== "https:" || url.username || url.password || url.port) return unsafe;
  if (isAddress(host) || internal(host)) return unsafe;

  if (devHosts.includes(host)) {
    return { ok: true, source: "direct", ref: url.href, url: redact(url.href) };
  }
  const site = sites.find((candidate) => candidate.hosts.includes(host));
  const parts = url.pathname.split("/").filter(Boolean);
  const video = site?.read(url, parts);
  return site && video
    ? { ok: true, source: site.source, ...video }
    : { ok: false, failure: "unsupported-link", url: redact(input) };
};

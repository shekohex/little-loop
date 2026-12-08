/**
 * Facebook reels and public videos. A public video's page carries its MP4
 * addresses in the data for its own player. The page also preloads the videos
 * that would play next, so only the one with the asked-for id counts. If
 * Facebook will not show the page to a visitor, it is asked once more with the
 * operator's cookies, if any were given.
 */
import * as Effect from "effect/Effect";
import { mostTelling } from "./cascade.ts";
import type { Jar } from "./cookies.ts";
import { importError } from "./errors.ts";
import type { Http } from "./net.ts";
import {
  at,
  browserHeaders,
  desktopAgent,
  type Found,
  type Json,
  number,
  objects,
  pageData,
  type Source,
  text,
} from "./source.ts";

const idIn = (url: URL) =>
  /\/(?:reel|videos(?:\/[^/]+)?)\/(\d+)/.exec(url.pathname)?.[1] ?? url.searchParams.get("v");

interface Video {
  readonly files: ReadonlyArray<string>;
  readonly details: Record<string, Json>;
  readonly title: string | null;
}

/** The player data for this id, with what surrounds it. */
const find = (html: string, id: string): Video | null => {
  let files: string[] = [];
  const details: Record<string, Json> = {};
  let title: string | null = null;
  for (const data of pageData(html, id)) {
    for (const object of objects(data)) {
      if (object.id === id) {
        const found = [object.browser_native_hd_url, object.browser_native_sd_url].flatMap(
          (value) => text(value) ?? [],
        );
        if (found.length > files.length) files = found;
        for (const key of ["length_in_second", "playable_duration_in_ms", "preferred_thumbnail"]) {
          if (object[key] !== undefined) details[key] ??= object[key];
        }
      }
      // The caption sits beside the video inside its story.
      if (at(object.short_form_video_context, "playback_video", "id") === id) {
        title ??= text(at(object.message, "text"));
      }
    }
  }
  return files.length > 0 ? { files, details, title } : null;
};

const entities: Record<string, string> = { amp: "&", quot: '"', lt: "<", gt: ">", "#039": "'" };

const meta = (html: string, name: string) => {
  const value = new RegExp(`<meta property="${name}" content="([^"]*)"`).exec(html)?.[1];
  return value
    ? value.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, code: string) =>
        code.startsWith("#x")
          ? String.fromCodePoint(Number.parseInt(code.slice(2), 16))
          : (entities[code] ??
            (code.startsWith("#") ? String.fromCodePoint(+code.slice(1)) : whole)),
      )
    : null;
};

const visit = (ref: string, http: Http, jar: Jar | null, which: number) =>
  Effect.gen(function* () {
    const address = ref.startsWith("watch/")
      ? `https://fb.watch/${ref.slice("watch/".length)}/`
      : ref.startsWith("share/")
        ? `https://www.facebook.com/${ref}/`
        : `https://www.facebook.com/reel/${ref}`;
    const page = yield* http.page(address, {
      headers: { ...browserHeaders, ...(jar ? { cookie: jar.header() } : {}) },
    });
    jar?.keep(page.headers["set-cookie"]);
    if (page.url.pathname.startsWith("/login")) {
      return yield* importError("unavailable", "Facebook asks to sign in");
    }
    if (page.status === 404) return yield* importError("unavailable", "no such page");
    if (page.status !== 200) {
      return yield* importError("provider", `Facebook answered ${page.status}`);
    }

    // A share link only says which video once it has been followed.
    const id = /^\d+$/.test(ref)
      ? ref
      : (idIn(page.url) ?? /<meta property="og:url" content="[^"]*?(\d{8,})/.exec(page.text)?.[1]);
    const video = id ? find(page.text, id) : null;
    if (!id || !video) {
      // Its own "this content isn't available" page.
      if (page.text.includes("CometErrorRoot")) {
        return yield* importError("unavailable", "private or removed");
      }
      return yield* importError("provider", "no video data in the page");
    }
    const url = video.files[which];
    if (!url) return null;

    const milliseconds = number(video.details.playable_duration_in_ms);
    return {
      title: video.title ?? meta(page.text, "og:description"),
      durationSeconds:
        number(video.details.length_in_second) ?? (milliseconds ? milliseconds / 1000 : null),
      thumbnailUrl:
        text(at(video.details.preferred_thumbnail, "image", "uri")) ?? meta(page.text, "og:image"),
      canonicalUrl: `https://www.facebook.com/reel/${id}`,
      media: {
        kind: "file",
        file: { url, headers: { "user-agent": desktopAgent } },
        bytes: null,
      },
    } satisfies Found;
  });

export const facebook = (jar: Jar | null): Source => ({
  hosts: ["www.facebook.com", "web.facebook.com", "m.facebook.com", "fb.watch", "*.fbcdn.net"],
  plan: (ref, http) =>
    Effect.succeed({
      steps: [
        // The sharp file, then the small one if that is too large or fails.
        { name: "facebook-page-hd", find: visit(ref, http, null, 0) },
        { name: "facebook-page-sd", find: visit(ref, http, null, 1) },
        ...(jar ? [{ name: "facebook-page-cookies", find: visit(ref, http, jar, 0) }] : []),
      ],
      verdict: (failures) => Effect.succeed(mostTelling(failures)),
    }),
});

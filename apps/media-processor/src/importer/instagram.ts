/**
 * Instagram reels and video posts. A public post can be embedded in any web
 * page, and the embed carries the video's address. The post's own page does too
 * when the embed does not. When neither does, Instagram's embed description
 * service says whether the post exists at all.
 */
import * as Effect from "effect/Effect";
import { importError } from "./errors.ts";
import type { Http } from "./net.ts";
import {
  at,
  browserHeaders,
  desktopAgent,
  list,
  number,
  objects,
  pageData,
  parse,
  type Resolved,
  type Source,
  text,
} from "./source.ts";

const appAgent =
  "Instagram 275.0.0.27.98 Android (33/13; 280dpi; 720x1423; Xiaomi; Redmi 7; onclite; qcom; en_US; 458229237)";

const canonical = (code: string) => `https://www.instagram.com/reel/${code}/`;

const resolved = (
  code: string,
  provider: string,
  video: string,
  about: { title: string | null; duration: number | null; picture: string | null },
): Resolved => ({
  title: about.title,
  durationSeconds: about.duration,
  thumbnailUrl: about.picture,
  canonicalUrl: canonical(code),
  provider,
  media: [{ url: video, headers: { "user-agent": desktopAgent } }],
  sizeBytes: null,
});

/** A shared link redirects to the post; a plain client is sent there at once. */
const codeOf = Effect.fn("instagram.codeOf")(function* (ref: string, http: Http) {
  if (!ref.startsWith("share/")) return ref;
  const { url } = yield* http.head(`https://www.instagram.com/${ref}/`, {
    headers: { "user-agent": "curl/8.7.1" },
  });
  const code = /\/(?:reel|reels|p|tv)\/([\w-]+)/.exec(url.pathname)?.[1];
  return code ?? (yield* importError("unavailable", "the shared link leads to no post"));
});

const fromEmbed = Effect.fn("instagram.embed")(function* (code: string, http: Http) {
  const page = yield* http.page(`https://www.instagram.com/p/${code}/embed/captioned/`, {
    headers: browserHeaders,
  });
  const quoted = /"contextJSON":("(?:[^"\\]|\\.)*")/.exec(page.text)?.[1];
  const context = quoted ? parse(parse(quoted) as string) : undefined;
  const post =
    at(context, "gql_data", "shortcode_media") ?? at(context, "gql_data", "xdt_shortcode_media");
  if (!post) return null;

  const items = [
    post,
    ...list(at(post, "edge_sidecar_to_children", "edges")).map((edge) => at(edge, "node")),
  ];
  const video = items.find((item) => text(at(item, "video_url")));
  const url = text(at(video, "video_url"));
  if (!url) {
    // A post of pictures; a video without an address is for the page to answer.
    if (items.some((item) => at(item, "is_video") === true)) return null;
    return yield* importError("no-video", "a post without a video");
  }
  return resolved(code, "instagram-embed", url, {
    title: text(at(post, "edge_media_to_caption", "edges", 0, "node", "text")),
    duration: number(at(video, "video_duration")),
    picture: text(at(video, "display_url")),
  });
});

const fromPage = Effect.fn("instagram.page")(function* (code: string, http: Http) {
  const page = yield* http.page(canonical(code), { headers: browserHeaders });
  for (const data of pageData(page.text, "video_versions")) {
    for (const post of objects(data)) {
      if (post.code !== code) continue;
      const url = text(at(post.video_versions, 0, "url"));
      if (!url) continue;
      return resolved(code, "instagram-page", url, {
        title: text(at(post.caption, "text")),
        duration: number(post.video_duration),
        picture: text(at(post.image_versions2, "candidates", 0, "url")),
      });
    }
  }
  return null;
});

const resolve = Effect.fn("instagram.resolve")(function* (ref: string, http: Http) {
  const code = yield* codeOf(ref, http);
  const found = (yield* fromEmbed(code, http)) ?? (yield* fromPage(code, http));
  if (found) return found;

  const about = yield* http.page(
    `https://i.instagram.com/api/v1/oembed/?url=${encodeURIComponent(canonical(code))}`,
    { headers: { "user-agent": appAgent } },
  );
  // 404: gone or private. 400: not for everyone, by age or country.
  if (about.status === 404 || about.status === 400) {
    return yield* importError("unavailable", `oembed answered ${about.status}`);
  }
  return yield* importError("provider", `no video address (oembed ${about.status})`);
});

export const instagram: Source = {
  hosts: ["www.instagram.com", "i.instagram.com", "*.cdninstagram.com", "*.fbcdn.net"],
  resolve,
};

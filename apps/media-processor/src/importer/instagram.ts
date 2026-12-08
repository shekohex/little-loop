/**
 * Instagram reels and video posts, asked four ways before any account is used:
 * the app's media interface, the embed any web page can show, the web page's own
 * query, and the post page. Which of them answers a signed-out visitor changes
 * often, and by address. With the operator's cookies the first and third are
 * asked again, signed in, and a private account's post is still refused.
 */
import { randomBytes } from "node:crypto";
import * as Effect from "effect/Effect";
import type { Jar } from "./cookies.ts";
import { type ImportError, importError } from "./errors.ts";
import type { Http } from "./net.ts";
import {
  at,
  browserHeaders,
  desktopAgent,
  type Found,
  type Json,
  list,
  number,
  objects,
  pageData,
  parse,
  type Source,
  type Step,
  text,
} from "./source.ts";

const appHeaders = {
  "user-agent":
    "Instagram 275.0.0.27.98 Android (33/13; 280dpi; 720x1423; Xiaomi; Redmi 7; onclite; qcom; en_US; 458229237)",
  "accept-language": "en-US",
  "x-ig-app-locale": "en_US",
  "x-ig-device-locale": "en_US",
  "x-ig-mapped-locale": "en_US",
  "x-ig-app-id": "567067343352427",
  "x-fb-http-engine": "Liger",
};
const webAppId = "936619743392459";
/** The web client's "show me this post" query. */
const postQuery = { doc: "8845758582119845", name: "PolarisPostActionLoadPostQueryQuery" };

const canonical = (code: string) => `https://www.instagram.com/reel/${code}/`;

const result = (
  code: string,
  video: string,
  about: { title: string | null; duration: number | null; picture: string | null },
): Found => ({
  title: about.title,
  durationSeconds: about.duration,
  thumbnailUrl: about.picture,
  canonicalUrl: canonical(code),
  media: {
    kind: "file",
    file: { url: video, headers: { "user-agent": desktopAgent } },
    bytes: null,
  },
});

const refusePrivate = (owner: Json) =>
  at(owner, "is_private") === true ? importError("private", "from a private account") : undefined;

/**
 * What the embed description service says of a post it will not describe: gone
 * or private (404, no telling which), or held back by age or by country (400).
 */
const heldBack = (status: number, body: string) => {
  if (status !== 400 && status !== 404) return null;
  const said = `${text(at(parse(body), "message"))} ${text(at(parse(body), "title"))}`;
  const failure = /\bunder \d+|\bage\b|restricted/i.test(said)
    ? "age-restricted"
    : /geoblock|country/i.test(said)
      ? "region-blocked"
      : "unavailable";
  return importError(failure, `oembed answered ${status}`);
};

/** The shape the app's interface and the post page use. */
const fromItem = (code: string, item: Json) =>
  Effect.gen(function* () {
    const refused = refusePrivate(at(item, "user"));
    if (refused) return yield* refused;
    const parts = [item, ...list(at(item, "carousel_media"))];
    const video = parts.find((part) => text(at(part, "video_versions", 0, "url")));
    const url = text(at(video, "video_versions", 0, "url"));
    if (!url) {
      if (!item || parts.some((part) => number(at(part, "media_type")) === 2)) return null;
      return yield* importError("no-video", "a post without a video");
    }
    return result(code, url, {
      title: text(at(item, "caption", "text")),
      duration: number(at(video, "video_duration")),
      picture: text(at(video, "image_versions2", "candidates", 0, "url")),
    });
  });

/** The shape the embed and the web query use. */
const fromPost = (code: string, post: Json) =>
  Effect.gen(function* () {
    if (!post) return null;
    const refused = refusePrivate(at(post, "owner"));
    if (refused) return yield* refused;
    const items = [
      post,
      ...list(at(post, "edge_sidecar_to_children", "edges")).map((edge) => at(edge, "node")),
    ];
    const video = items.find((item) => text(at(item, "video_url")));
    const url = text(at(video, "video_url"));
    if (!url) {
      if (items.some((item) => at(item, "is_video") === true)) return null;
      return yield* importError("no-video", "a post without a video");
    }
    return result(code, url, {
      title: text(at(post, "edge_media_to_caption", "edges", 0, "node", "text")),
      duration: number(at(video, "video_duration")),
      picture: text(at(video, "display_url")),
    });
  });

/** The embed description service: the post's number, or why there is none. */
const describe = (code: string, http: Http, jar: Jar | null) =>
  http.page(`https://i.instagram.com/api/v1/oembed/?url=${encodeURIComponent(canonical(code))}`, {
    headers: appHeaders,
    jar,
  });

const mobile = (code: string, http: Http, jar: Jar | null) =>
  Effect.gen(function* () {
    const about = yield* describe(code, http, jar);
    const id = text(at(parse(about.text), "media_id"));
    if (!id || !/^[\d_]+$/.test(id)) return null;
    const answer = yield* http.page(`https://i.instagram.com/api/v1/media/${id}/info/`, {
      headers: appHeaders,
      jar,
    });
    if (answer.status !== 200) {
      const message = text(at(parse(answer.text), "message")) ?? "no message";
      return yield* importError("provider", `media interface ${answer.status}: ${message}`);
    }
    return yield* fromItem(code, at(parse(answer.text), "items", 0));
  });

const embedPage = (code: string, http: Http, jar: Jar | null) =>
  http.page(`https://www.instagram.com/p/${code}/embed/captioned/`, {
    headers: browserHeaders,
    jar,
  });

const embed = (code: string, http: Http) =>
  Effect.gen(function* () {
    const { text: html } = yield* embedPage(code, http, null);
    const quoted = /"contextJSON":("(?:[^"\\]|\\.)*")/.exec(html)?.[1];
    const context = quoted ? parse(parse(quoted) as string) : undefined;
    // A single photo comes as a plain picture, with no description of the post.
    if (!context && html.includes('data-media-type="GraphImage"')) {
      return yield* importError("no-video", "a photo");
    }
    return yield* fromPost(
      code,
      at(context, "gql_data", "shortcode_media") ?? at(context, "gql_data", "xdt_shortcode_media"),
    );
  });

/** The query a signed-out browser sends, dressed with the embed page's values. */
const graphql = (code: string, http: Http, jar: Jar | null) =>
  Effect.gen(function* () {
    const { text: html } = yield* embedPage(code, http, jar);
    const value = (pattern: RegExp) => pattern.exec(html)?.[1];
    const csrf =
      value(/"csrf_token":"([\w-]+)"/) ?? randomBytes(24).toString("base64url").slice(0, 32);
    const lsd = value(/\["LSD",\[\],\{"token":"([\w-]+)"/) ?? randomBytes(9).toString("base64url");
    const device = value(/"device_id":"([\w-]+)"/);
    const machine = value(/"machine_id":"([\w-]+)"/);
    const anonymous = [
      `csrftoken=${csrf}`,
      ...(device ? [`ig_did=${device}`] : []),
      ...(machine ? [`mid=${machine}`] : []),
      "ig_nrcb=1",
    ].join("; ");
    const own = jar?.header();
    const answer = yield* http.page("https://www.instagram.com/graphql/query", {
      method: "POST",
      headers: {
        "user-agent": desktopAgent,
        "content-type": "application/x-www-form-urlencoded",
        "sec-fetch-site": "same-origin",
        "x-ig-app-id": webAppId,
        "x-asbd-id": "129477",
        "x-fb-lsd": lsd,
        "x-fb-friendly-name": postQuery.name,
        "x-csrftoken": own ? (/csrftoken=([\w-]+)/.exec(own)?.[1] ?? csrf) : csrf,
        ...(own ? {} : { cookie: anonymous }),
      },
      jar,
      body: new URLSearchParams({
        lsd,
        fb_api_caller_class: "RelayModern",
        fb_api_req_friendly_name: postQuery.name,
        variables: JSON.stringify({ shortcode: code }),
        server_timestamps: "true",
        doc_id: postQuery.doc,
      }).toString(),
    });
    if (answer.text.includes('"tracePolicy":"polaris.privatePostPage"')) {
      return yield* importError("private", "the web query says it is private");
    }
    const data = at(parse(answer.text), "data");
    const post = at(data, "xdt_shortcode_media") ?? at(data, "shortcode_media");
    if (!post) {
      const message = text(at(parse(answer.text), "message")) ?? "no post in the answer";
      return yield* importError("provider", `web query ${answer.status}: ${message}`);
    }
    return yield* fromPost(code, post);
  });

const postPage = (code: string, http: Http) =>
  Effect.gen(function* () {
    const answer = yield* http.page(canonical(code), { headers: browserHeaders });
    for (const data of pageData(answer.text, "video_versions")) {
      for (const post of objects(data)) {
        if (post.code === code && post.video_versions) return yield* fromItem(code, post);
      }
    }
    return null;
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

export const instagram = (jar: Jar | null): Source => ({
  hosts: ["www.instagram.com", "i.instagram.com", "*.cdninstagram.com", "*.fbcdn.net"],
  plan: (ref, http) =>
    Effect.map(codeOf(ref, http), (code) => {
      const steps: Step[] = [
        { name: "instagram-mobile", find: mobile(code, http, null) },
        { name: "instagram-embed", find: embed(code, http) },
        { name: "instagram-graphql", find: graphql(code, http, null) },
        { name: "instagram-page", find: postPage(code, http) },
        ...(jar
          ? [
              { name: "instagram-mobile-cookies", find: mobile(code, http, jar) },
              { name: "instagram-graphql-cookies", find: graphql(code, http, jar) },
            ]
          : []),
      ];
      return {
        steps,
        verdict: (failures: ReadonlyArray<ImportError>) =>
          describe(code, http, null).pipe(
            Effect.map(
              (about) =>
                failures.find((error) => error.failure === "private") ??
                heldBack(about.status, about.text) ??
                failures.find((error) => error.failure === "network") ??
                importError("provider", `every way refused (oembed ${about.status})`),
            ),
            Effect.catch((error: ImportError) => Effect.succeed(error)),
          ),
      };
    }),
});

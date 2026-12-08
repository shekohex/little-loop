/**
 * YouTube, Shorts included. We ask the player interface as the Android app does,
 * with a visitor id and no account. That answer usually includes one ordinary MP4
 * with picture and sound (360p) that downloads completely. The sharper separate
 * streams stop after about a minute without a proof-of-origin token, which we do
 * not forge.
 */
import * as Effect from "effect/Effect";
import { importError } from "./errors.ts";
import type { Http } from "./net.ts";
import { at, list, number, parse, type Resolved, type Source, text } from "./source.ts";

const client = {
  clientName: "ANDROID",
  clientVersion: "20.10.38",
  androidSdkVersion: 30,
  osName: "Android",
  osVersion: "11",
  hl: "en",
  gl: "US",
};
const userAgent = `com.google.android.youtube/${client.clientVersion} (Linux; U; Android 11) gzip`;

/** Without one, the answer often leaves the MP4 out. */
const visitorId = (http: Http) =>
  http
    .page("https://www.youtube.com/sw.js_data", { headers: { "user-agent": userAgent } })
    .pipe(Effect.map((page) => /"(Cg[\w%-]{20,})"/.exec(page.text)?.[1] ?? null));

/** Whether the MP4 is in the answer depends on the visitor id we happen to get. */
const attempts = 5;

/** One question to the player, as one new visitor. */
const ask = Effect.fn("youtube.ask")(function* (id: string, http: Http) {
  const visitorData = yield* visitorId(http);
  const page = yield* http.page("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": userAgent,
      "x-youtube-client-name": "3",
      "x-youtube-client-version": client.clientVersion,
      ...(visitorData ? { "x-goog-visitor-id": visitorData } : {}),
    },
    body: JSON.stringify({
      context: { client: { ...client, ...(visitorData ? { visitorData } : {}) } },
      videoId: id,
    }),
  });
  const answer = parse(page.text);
  if (page.status !== 200 || !answer) {
    return yield* importError("provider", `player answered ${page.status}`, true);
  }

  const status = text(at(answer, "playabilityStatus", "status"));
  const reason = text(at(answer, "playabilityStatus", "reason")) ?? "";
  if (status !== "OK") {
    // Being taken for a robot says nothing about the video.
    if (/bot|reload/i.test(reason) || !status) {
      return yield* importError("provider", `refused us: ${reason}`);
    }
    return yield* importError("unavailable", `${status}: ${reason}`);
  }
  if (at(answer, "videoDetails", "isLive") === true) {
    return yield* importError("unavailable", "a live stream");
  }

  const [best] = list(at(answer, "streamingData", "formats"))
    .filter((format) => text(at(format, "url")) && text(at(format, "mimeType"))?.includes("mp4"))
    .sort((a, b) => (number(at(b, "height")) ?? 0) - (number(at(a, "height")) ?? 0));
  return { answer, best };
});

const resolve = Effect.fn("youtube.resolve")(function* (id: string, http: Http) {
  let { answer, best } = yield* ask(id, http);
  for (let tried = 1; tried < attempts && !best; tried++) {
    ({ answer, best } = yield* ask(id, http));
  }
  const url = text(at(best, "url"));
  if (!url) return yield* importError("provider", "no file with picture and sound", true);

  return {
    title: text(at(answer, "videoDetails", "title")),
    durationSeconds: number(at(answer, "videoDetails", "lengthSeconds")),
    thumbnailUrl: text(
      at(list(at(answer, "videoDetails", "thumbnail", "thumbnails")).at(-1), "url"),
    ),
    canonicalUrl: `https://www.youtube.com/watch?v=${id}`,
    provider: "youtube-android",
    media: [{ url, headers: { "user-agent": userAgent }, chunkBytes: 8 * 1024 * 1024 }],
    sizeBytes: number(at(best, "contentLength")),
  } satisfies Resolved;
});

export const youtube: Source = {
  hosts: ["www.youtube.com", "*.googlevideo.com", "i.ytimg.com"],
  resolve,
};

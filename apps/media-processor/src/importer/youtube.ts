/**
 * YouTube, Shorts included, through `youtubei.js`, which speaks the interfaces
 * YouTube's own apps use. Which of those apps still gets whole files changes
 * from month to month, so they are asked in turn:
 *
 * 1. H.264 up to 1080p with AAC sound, put together by the decoder, from the
 *    iOS, Android, Kids, TV, web and embedded apps in turn;
 * 2. the same with a proof-of-origin token, if the operator runs a token server;
 * 3. an HLS playlist;
 * 4. the single 360p MP4;
 * 5. only then with the operator's cookies, if any were given.
 *
 * Some apps' addresses must be rewritten by a function in YouTube's player
 * script. That is code from outside, so it runs in the decoder, never here. The
 * script is fetched afresh every quarter of an hour, and after it fails.
 */
import * as Effect from "effect/Effect";
import { Constants, Innertube, Log, Parser, Platform, type Types, type YT } from "youtubei.js";
import { log } from "../log.ts";
import type { Limits } from "../protocol.ts";
import { mostTelling } from "./cascade.ts";
import type { Jar } from "./cookies.ts";
import { ImportError, importError } from "./errors.ts";
import { bestVariant } from "./hls.ts";
import { asImportError, type Download, guardedFetch, type Http, reachesEnd } from "./net.ts";
import { desktopAgent, type Found, type Media, type Source, type Step } from "./source.ts";
import type { Tokens } from "./youtube-session.ts";

// Its logs quote addresses, tokens and all.
Log.setLevel(Log.Level.NONE);
Parser.setParserErrorHandler(() => {});

const hosts = [
  "www.youtube.com",
  "www.youtubekids.com",
  "youtubei.googleapis.com",
  "*.googlevideo.com",
  "i.ytimg.com",
];

const maxSide = 1080;
/** A request for more than this is paced down to playing speed. */
const chunkBytes = 2 * 1024 * 1024;
/** The player script changes every few days. */
const sessionMs = 15 * 60_000;

type Client = Types.InnerTubeClient;
type Info = YT.VideoInfo;
type Format = NonNullable<Info["streaming_data"]>["formats"][number];

/** Who is asking: nobody, someone with a token, or the operator's account. */
type Identity = "anonymous" | "token" | "cookies";

const agents: Partial<Record<Client, string>> = {
  IOS: Constants.CLIENTS.IOS.USER_AGENT,
  ANDROID: Constants.CLIENTS.ANDROID.USER_AGENT,
};

export interface Options {
  /** Runs a piece of YouTube's player script somewhere harmless. */
  readonly evaluate: (script: string) => Promise<unknown>;
  readonly tokens: Tokens | null;
  readonly jar: Jar | null;
  /** Which steps to try, in order, when the operator says so (`YT_STEPS`). */
  readonly only: ReadonlyArray<string>;
}

const sessions = new Map<Identity, { readonly at: number; readonly made: Promise<Innertube> }>();

/** For when the cookies or the token server in use change. */
export const forgetSessions = () => sessions.clear();

/** One client library session per identity, remade now and then. */
const sessionFor = (identity: Identity, options: Options): Promise<Innertube> => {
  const known = sessions.get(identity);
  if (known && Date.now() - known.at < sessionMs) return known.made;
  const fetch = guardedFetch(hosts, identity === "cookies" ? options.jar : null);
  const make = async (): Promise<Innertube> => {
    if (identity === "token") {
      const anonymous: Innertube = await sessionFor("anonymous", options);
      const visitor: string | undefined = anonymous.session.context.client.visitorData;
      const token = visitor ? await options.tokens?.(visitor) : undefined;
      return Innertube.create({
        fetch,
        ...(visitor ? { visitor_data: visitor } : {}),
        ...(token ? { po_token: token } : {}),
      });
    }
    const cookie = identity === "cookies" ? options.jar?.header() : undefined;
    return Innertube.create({ fetch, ...(cookie ? { cookie } : {}) });
  };
  const made = make();
  sessions.set(identity, { at: Date.now(), made });
  made.catch(() => sessions.delete(identity));
  return made;
};

const failed = (error: unknown) => {
  if (error instanceof ImportError) return error;
  const cause = (error as { cause?: unknown }).cause;
  if (cause instanceof ImportError) return cause;
  const message = error instanceof Error ? error.message : String(error);
  if (/video is private/i.test(message)) return importError("private", message);
  return /video is unavailable/i.test(message)
    ? importError("unavailable", message)
    : importError("provider", asImportError(error).detail);
};

/** Why an app was not given the video, from what it was told. */
const refusal = (status: string | undefined, reason: string) => {
  // Being taken for a robot says nothing about the video.
  if (!status || /\bbot\b|reload/i.test(reason)) return "provider";
  if (/^(AGE|CONTENT)_/.test(status) || /\bage\b|inappropriate for some users/i.test(reason)) {
    return "age-restricted";
  }
  if (/private|members.only|join this channel/i.test(reason)) return "private";
  return /\b(country|region|location)\b/i.test(reason) ? "region-blocked" : "unavailable";
};

const attempt = <A>(work: () => Promise<A>) => Effect.tryPromise({ try: work, catch: failed });

/** One answer from the player interface, and the session that got it. */
interface Answer {
  readonly yt: Innertube;
  readonly info: Info;
  readonly client: Client;
  readonly identity: Identity;
}

const ask = (id: string, client: Client, identity: Identity, options: Options) =>
  Effect.gen(function* () {
    const yt = yield* attempt(() => sessionFor(identity, options));
    const bound =
      identity === "token" ? yield* attempt(async () => options.tokens?.(id)) : undefined;
    const info = yield* attempt(() =>
      yt.getBasicInfo(id, { client, ...(bound ? { po_token: bound } : {}) }),
    );
    const status = info.playability_status?.status;
    const reason = info.playability_status?.reason ?? "";
    if (status !== "OK") {
      return yield* importError(refusal(status, reason), `${client}: ${status} ${reason}`);
    }
    if (info.basic_info.is_live) return yield* importError("unavailable", "a live stream");
    // Not even with an account that can see it.
    if (info.basic_info.is_private) return yield* importError("private", "a private video");
    return { yt, info, client, identity } satisfies Answer;
  });

const found = (id: string, { info }: Answer, media: Media): Found => ({
  title: info.basic_info.title ?? null,
  durationSeconds: info.basic_info.duration || null,
  thumbnailUrl: info.basic_info.thumbnail?.[0]?.url ?? null,
  canonicalUrl: `https://www.youtube.com/watch?v=${id}`,
  media,
});

const download = (answer: Answer, format: Format) =>
  attempt(async () => {
    const url = await format.decipher(answer.yt.session.player).catch((error: unknown) => {
      // The next try starts with the player script as it is now.
      sessions.delete(answer.identity);
      throw error;
    });
    return {
      url,
      headers: { "user-agent": agents[answer.client] ?? desktopAgent },
      chunkBytes,
    } satisfies Download;
  });

const shortSide = (format: Format) => Math.min(format.width ?? 0, format.height ?? 0);
const area = (format: Format) => (format.width ?? 0) * (format.height ?? 0);
const size = (format: Format) => Number(format.content_length ?? 0);
const usable = (format: Format) => Boolean(format.url || format.signature_cipher || format.cipher);

/** The best H.264 picture and AAC sound that fit in the limit together. */
const choose = (formats: ReadonlyArray<Format>, maxBytes: number) => {
  const [audio] = formats
    .filter((f) => usable(f) && !f.has_video && f.mime_type.includes("mp4a") && !f.is_drc)
    // The voice it was made with, not a dub.
    .sort(
      (a, b) =>
        Number(b.is_original !== false) - Number(a.is_original !== false) || b.bitrate - a.bitrate,
    );
  const videos = formats
    .filter((f) => usable(f) && f.mime_type.includes("avc1") && shortSide(f) <= maxSide)
    .sort((a, b) => area(b) - area(a) || b.bitrate - a.bitrate);
  if (!audio || videos.length === 0) return null;
  const video = videos.find((f) => size(f) + size(audio) <= maxBytes);
  return { video, audio };
};

const adaptive = (id: string, answer: Answer, limits: Limits) =>
  Effect.gen(function* () {
    const chosen = choose(answer.info.streaming_data?.adaptive_formats ?? [], limits.maxBytes);
    if (!chosen) return null;
    if (!chosen.video) return yield* importError("too-large", "every picture size is too large");
    const video = yield* download(answer, chosen.video);
    const audio = yield* download(answer, chosen.audio);
    for (const [media, format] of [
      [video, chosen.video],
      [audio, chosen.audio],
    ] as const) {
      if (size(format) && !(yield* reachesEnd(media, hosts, size(format)))) {
        log("stream stops short", { video: id, client: answer.client, itag: format.itag });
        return null;
      }
    }
    const bytes = size(chosen.video) + size(chosen.audio);
    log("streams chosen", {
      video: id,
      client: answer.client,
      picture: `${chosen.video.width}x${chosen.video.height}`,
      itags: [chosen.video.itag, chosen.audio.itag],
    });
    return found(id, answer, { kind: "pair", video, audio, bytes: bytes || null });
  });

const playlist = (id: string, answer: Answer, http: Http) =>
  Effect.gen(function* () {
    const address = answer.info.streaming_data?.hls_manifest_url;
    if (!address) return null;
    const headers = { "user-agent": agents[answer.client] ?? desktopAgent };
    const master = yield* http.page(address, { headers });
    const variant = master.status === 200 ? bestVariant(master.text, address, maxSide) : null;
    return variant ? found(id, answer, { kind: "hls", ...variant, headers, bytes: null }) : null;
  });

const progressive = (id: string, answer: Answer) =>
  Effect.gen(function* () {
    const [format] = (answer.info.streaming_data?.formats ?? [])
      .filter((f) => usable(f) && f.mime_type.includes("mp4"))
      .sort((a, b) => area(b) - area(a));
    if (!format) return null;
    const file = yield* download(answer, format);
    return found(id, answer, { kind: "file", file, bytes: size(format) || null });
  });

type Kind = "adaptive" | "hls" | "360p";

const aboutTheVideo = ["unavailable", "private", "age-restricted", "region-blocked"];

/** Name, app, who is asking, what to take from the answer. */
const ladder: ReadonlyArray<readonly [string, Client, Identity, Kind]> = [
  ["ios", "IOS", "anonymous", "adaptive"],
  ["android", "ANDROID", "anonymous", "adaptive"],
  ["kids", "YTKIDS", "anonymous", "adaptive"],
  ["tv", "TV", "anonymous", "adaptive"],
  ["tv-simply", "TV_SIMPLY", "anonymous", "adaptive"],
  ["web", "WEB", "anonymous", "adaptive"],
  ["mweb", "MWEB", "anonymous", "adaptive"],
  ["embedded", "WEB_EMBEDDED", "anonymous", "adaptive"],
  ["token-embedded", "WEB_EMBEDDED", "token", "adaptive"],
  ["token-kids", "YTKIDS", "token", "adaptive"],
  ["visionos-hls", "VISIONOS", "anonymous", "hls"],
  ["ios-hls", "IOS", "anonymous", "hls"],
  ["android-360p", "ANDROID", "anonymous", "360p"],
  ["kids-360p", "YTKIDS", "anonymous", "360p"],
  ["mweb-360p", "MWEB", "anonymous", "360p"],
  ["cookies-kids", "YTKIDS", "cookies", "adaptive"],
  ["cookies-tv", "TV", "cookies", "adaptive"],
  ["cookies-web", "WEB", "cookies", "adaptive"],
];

export const youtube = (options: Options): Source => {
  Platform.shim.eval = async (data) =>
    (await options.evaluate(data.output)) as Awaited<ReturnType<typeof Platform.shim.eval>>;

  const rungs = (
    options.only.length > 0
      ? options.only.flatMap((name) => ladder.filter(([known]) => known === name))
      : ladder
  ).filter(
    ([, , identity]) =>
      identity === "anonymous" || (identity === "token" ? options.tokens : options.jar) !== null,
  );

  return {
    hosts,
    plan: (id, http, limits) =>
      Effect.sync(() => {
        /** Some app was shown the video, so it exists and is not private. */
        let seen = false;
        const answers = new Map<string, Effect.Effect<Answer, ImportError>>();
        const answerFor = (client: Client, identity: Identity) =>
          Effect.suspend(() => {
            const key = `${client} ${identity}`;
            const known = answers.get(key);
            if (known) return known;
            return ask(id, client, identity, options).pipe(
              Effect.tap((answer) =>
                Effect.sync(() => {
                  seen = true;
                  answers.set(key, Effect.succeed(answer));
                }),
              ),
              Effect.tapError((error) => Effect.sync(() => answers.set(key, Effect.fail(error)))),
            );
          });

        const steps: ReadonlyArray<Step> = rungs.map(([name, client, identity, kind]) => ({
          name: `youtube-${name}`,
          find: Effect.flatMap(answerFor(client, identity), (answer) =>
            kind === "adaptive"
              ? adaptive(id, answer, limits)
              : kind === "hls"
                ? playlist(id, answer, http)
                : progressive(id, answer),
          ),
        }));

        return {
          steps,
          verdict: (failures) =>
            Effect.sync(() =>
              // One app's refusal means little if another was shown the video.
              mostTelling(
                seen
                  ? [
                      ...failures.filter((error) => !aboutTheVideo.includes(error.failure)),
                      importError("provider", "no app was given a whole file"),
                    ]
                  : failures,
              ),
            ),
        };
      }),
  };
};

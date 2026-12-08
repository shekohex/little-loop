/**
 * A plain file at an address, from hosts named in `IMPORT_DEV_HOSTS`. Only the
 * `dev` stage is given any: it is how the downloader's guard and limits are
 * tried against real servers. Production has none, so this source cannot run.
 */
import * as Effect from "effect/Effect";
import { importError } from "./errors.ts";
import type { Http } from "./net.ts";
import type { Resolved, Source } from "./source.ts";

const resolve = Effect.fn("direct.resolve")(function* (address: string, http: Http) {
  const { status, url, headers } = yield* http.head(address);
  if (status === 404) return yield* importError("unavailable", "no such file");
  if (status !== 200) return yield* importError("provider", `answered ${status}`, true);
  const length = Number(headers["content-length"] ?? Number.NaN);
  return {
    title: decodeURIComponent(url.pathname.split("/").at(-1) ?? "") || null,
    durationSeconds: null,
    thumbnailUrl: null,
    canonicalUrl: `${url.protocol}//${url.host}${url.pathname}`,
    provider: "direct",
    media: [{ url: address, headers: {} }],
    sizeBytes: Number.isFinite(length) ? length : null,
  } satisfies Resolved;
});

export const direct = (hosts: ReadonlyArray<string>): Source => ({ hosts, resolve });

/**
 * A plain file at an address, from hosts named in `IMPORT_DEV_HOSTS`. Only the
 * `dev` stage is given any: it is how the downloader's guard and limits are
 * tried against real servers. Production has none, so this source cannot run.
 */
import * as Effect from "effect/Effect";
import { mostTelling } from "./cascade.ts";
import { importError } from "./errors.ts";
import type { Http } from "./net.ts";
import type { Found, Source } from "./source.ts";

const file = (address: string, http: Http) =>
  Effect.gen(function* () {
    const { status, url, headers } = yield* http.head(address);
    if (status === 404) return yield* importError("unavailable", "no such file");
    if (status !== 200) return yield* importError("provider", `answered ${status}`);
    const length = Number(headers["content-length"] ?? Number.NaN);
    return {
      title: decodeURIComponent(url.pathname.split("/").at(-1) ?? "") || null,
      durationSeconds: null,
      thumbnailUrl: null,
      canonicalUrl: `${url.protocol}//${url.host}${url.pathname}`,
      media: {
        kind: "file",
        file: { url: address, headers: {} },
        bytes: Number.isFinite(length) ? length : null,
      },
    } satisfies Found;
  });

export const direct = (hosts: ReadonlyArray<string>): Source => ({
  hosts,
  plan: (address, http) =>
    Effect.succeed({
      steps: [{ name: "direct", find: file(address, http) }],
      verdict: (failures) => Effect.succeed(mostTelling(failures)),
    }),
});

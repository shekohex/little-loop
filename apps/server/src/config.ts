import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";

/** The one URL the app is reached at: OAuth redirects and origin checks use it. */
export const publicOrigin = Effect.gen(function* () {
  const dev = (yield* Alchemy.Stage) === "dev";
  const configured = Config.String("PUBLIC_ORIGIN");
  // `--env-file` wins over the shell, so development overrides under its own
  // name, which no other stage reads.
  const value = yield* dev
    ? Config.String("DEV_PUBLIC_ORIGIN").pipe(Config.orElse(() => configured))
    : configured;
  const url = URL.parse(value);
  const schemes = dev ? ["http:", "https:"] : ["https:"];
  if (url === null || url.origin !== value || !schemes.includes(url.protocol)) {
    return yield* Effect.die(
      new Error("PUBLIC_ORIGIN must be a bare https origin such as https://app.example.com"),
    );
  }
  return value;
});

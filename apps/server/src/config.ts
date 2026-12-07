import * as Config from "effect/Config";
import * as Effect from "effect/Effect";

const bareOrigin = (value: string) => {
  const url = URL.parse(value);
  return url !== null && url.origin === value && /^https?:$/.test(url.protocol);
};

/** The one URL the app is reached at: OAuth redirects and origin checks use it. */
export const publicOrigin = Effect.gen(function* () {
  // `--env-file` wins over the shell, so development overrides under its own name.
  const value = yield* Config.String("DEV_PUBLIC_ORIGIN").pipe(
    Config.orElse(() => Config.String("PUBLIC_ORIGIN")),
  );
  if (!bareOrigin(value)) {
    return yield* Effect.die(
      new Error("PUBLIC_ORIGIN must be a bare origin such as https://app.example.com"),
    );
  }
  return value;
});

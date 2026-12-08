/**
 * Tries a source's ways one after another until one gives a video that can
 * really be had. `use` is what "had" means: a look checks the limits, a download
 * fetches the files, and either failing moves on to the next way.
 */
import * as Effect from "effect/Effect";
import { log } from "../log.ts";
import { type ImportError, type ImportFailure, importError } from "./errors.ts";
import type { Found, Plan } from "./source.ts";

/** Answers about the video or the server that no other way would change. */
const settled: ReadonlyArray<ImportFailure> = [
  "no-video",
  "too-long",
  "unsafe-link",
  "unsupported-link",
  "storage",
];

/**
 * The most telling of what went wrong: a reason given before a passing trouble,
 * and that before a flat no.
 */
export const mostTelling = (failures: ReadonlyArray<ImportError>) => {
  const order: ReadonlyArray<ImportFailure> = [
    "too-large",
    "age-restricted",
    "region-blocked",
    "private",
    "network",
    "timeout",
    "provider",
    "unavailable",
  ];
  for (const category of order) {
    const found = failures.find((error) => error.failure === category);
    if (found) return found;
  }
  return failures[0] ?? importError("provider", "no way offered a video");
};

export const cascade = <A>(
  plan: Plan,
  use: (found: Found) => Effect.Effect<A, ImportError>,
  about: Record<string, unknown>,
) =>
  Effect.gen(function* () {
    const failures: ImportError[] = [];
    for (const step of plan.steps) {
      const result = yield* step.find.pipe(
        Effect.flatMap((found) =>
          found ? Effect.map(use(found), (value) => ({ found, value })) : Effect.succeed(null),
        ),
        Effect.result,
      );
      if (result._tag === "Success") {
        if (result.success) {
          log("step worked", { ...about, provider: step.name });
          return { ...result.success, provider: step.name };
        }
        log("step had nothing", { ...about, provider: step.name });
        continue;
      }
      const error = result.failure;
      log("step failed", {
        ...about,
        provider: step.name,
        failure: error.failure,
        detail: error.detail,
      });
      if (settled.includes(error.failure)) return yield* error;
      failures.push(error);
    }
    return yield* yield* plan.verdict(failures);
  });

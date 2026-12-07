import type { BetterAuthPlugin } from "better-auth";
import type * as Effect from "effect/Effect";
import type { SqlClient, SqlError } from "effect/sql";

/** What the development sign-in adds to the auth store. */
export interface DevAuth {
  /** Lists the fake adults. */
  readonly seed: Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient>;
  readonly plugin: BetterAuthPlugin;
}

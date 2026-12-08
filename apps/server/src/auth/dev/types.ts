import type { BetterAuthPlugin } from "better-auth";
import type * as Effect from "effect/Effect";
import type { SqlClient, SqlError } from "effect/sql";
import type { JWTVerifyGetKey } from "jose";

/** What the development sign-in adds to the auth store. */
export interface DevAuth {
  /** Lists the fake adults. */
  readonly seed: Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient>;
  readonly plugin: BetterAuthPlugin;
  /** Stands in for Google when the Android app signs in. */
  readonly appSignInPage: () => Response;
  /** Also accepts ID tokens signed by a local key, to try the checks with. */
  readonly idTokenKeys: (jwk: string, google: JWTVerifyGetKey) => JWTVerifyGetKey;
}

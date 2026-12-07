import { BetterAuth, Database } from "@alchemy.run/better-auth";
import * as Workerd from "@alchemy.run/workerd";
import { SqliteClient } from "@effect/sql-sqlite-do";
import type { Member } from "@littleloop/shared";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Redacted from "effect/Redacted";
import { publicOrigin } from "../config.ts";
import { evaluateAccess, findEntry, seedInitialAdmin } from "./allowlist.ts";
import { durableObjectDialect } from "./dialect.ts";
import { authOptions } from "./options.ts";

/**
 * Better Auth, the allowlist and every adult session, in one SQLite-backed
 * Durable Object.
 */
export class AuthStore extends Workerd.DurableObject<AuthStore>()(
  "AuthStore",
  Effect.gen(function* () {
    const state = yield* Workerd.DurableObjectState;
    const migrations = yield* Workerd.SqlMigrations("./migrations/auth");
    const origin = yield* publicOrigin;
    const googleClientId = yield* Config.String("GOOGLE_CLIENT_ID");
    const googleClientSecret = yield* Config.Redacted("GOOGLE_CLIENT_SECRET");
    const initialAdminEmail = yield* Config.Redacted("INITIAL_ADMIN_EMAIL");

    // Built on first use: there is no storage while Alchemy plans a deploy.
    const sql = ManagedRuntime.make(
      Layer.suspend(() => SqliteClient.layer({ storage: state.raw.storage })),
    );

    /** The allowlist entry that lets this email in, or `null`. */
    const admit = (email: string, emailVerified: boolean) =>
      findEntry(email).pipe(
        Effect.flatMap((entry) => evaluateAccess(entry, emailVerified)),
        Effect.catchTag("AccessDenied", () => Effect.succeed(null)),
        Effect.orDie,
      );

    // Alchemy generates and keeps the signing secret.
    const betterAuth = yield* BetterAuth(
      authOptions({
        publicOrigin: origin,
        googleClientId,
        googleClientSecret: Redacted.value(googleClientSecret),
        isAllowed: (email, emailVerified) =>
          sql.runPromise(admit(email, emailVerified)).then((entry) => entry !== null),
      }),
    ).pipe(
      Effect.provide(
        Layer.succeed(Database, {
          provider: "sqlite",
          runtime: Effect.sync(() => ({
            dialect: durableObjectDialect(state.raw.storage.sql),
            type: "sqlite" as const,
            transaction: false,
          })),
        }),
      ),
    );

    return Effect.gen(function* () {
      yield* migrations.apply().pipe(Effect.orDie);
      yield* Effect.promise(() =>
        sql.runPromise(seedInitialAdmin(Redacted.value(initialAdminEmail)).pipe(Effect.orDie)),
      );

      return {
        /** `/api/auth/*`, handled by Better Auth. */
        fetch: betterAuth.fetch,

        /**
         * The signed-in adult behind these request headers, or `null`. The
         * allowlist is consulted every time, so suspending someone takes
         * effect at once.
         */
        getMember: (headers: Array<[string, string]>) =>
          Effect.gen(function* () {
            const session = yield* betterAuth.getSession(new Headers(headers)).pipe(Effect.orDie);
            if (!session) return null;
            const { user } = session;
            const entry = yield* Effect.promise(() =>
              sql.runPromise(admit(user.email, user.emailVerified)),
            );
            if (!entry) return null;
            const member: Member = {
              userId: user.id,
              email: entry.email,
              name: user.name,
              isServerAdmin: entry.isServerAdmin,
              householdId: entry.householdId,
            };
            return member;
          }),

        /** Reaching this proves storage opened and migrations ran. */
        ping: () => Effect.succeed(true),
      };
    });
    // A missing setting stops the deploy.
  }).pipe(Effect.orDie),
) {}

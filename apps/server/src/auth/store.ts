import { BetterAuth, Database } from "@alchemy.run/better-auth";
import * as Workerd from "@alchemy.run/workerd";
import { SqliteClient } from "@effect/sql-sqlite-do";
import type { Member, NewDevice, PairRequest } from "@littleloop/shared";
import type { Locale } from "@littleloop/shared/locale";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Redacted from "effect/Redacted";
import type { SqlClient } from "effect/sql";
import { devAuth } from "#dev-auth";
import { appSignIn, publicOrigin } from "../config.ts";
import * as Devices from "../devices/repository.ts";
import * as Admin from "./admin.ts";
import {
  ensureOwnHousehold,
  evaluateAccess,
  findEntry,
  markSeen,
  parseEmailList,
  readLocale,
  saveLocale,
  syncEnvAdmins,
} from "./allowlist.ts";
import { appHandoff, keepHandoff, takeHandoff } from "./app-handoff.ts";
import * as Audit from "./audit.ts";
import { bindingCounts, claimApproval, holdsApproval, noticeEmailChange } from "./binding.ts";
import { durableObjectDialect } from "./dialect.ts";
import { googleKeys, googleNonce, keepNonce, takeNonce, verifyIdToken } from "./google-id-token.ts";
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
    const { googleAudiences: appAudiences } = yield* appSignIn;
    const stage = yield* Alchemy.Stage;
    // Two locks: only a `dev` build contains the module, and only the `dev`
    // stage turns it on.
    const dev = stage === "dev" ? devAuth : null;

    // Development has its own admin list, under its own name so that no other
    // stage can ever read it.
    const adminList = Config.Redacted("ADMIN_EMAILS");
    const adminEmails = parseEmailList(
      Redacted.value(
        yield* stage === "dev"
          ? Config.Redacted("DEV_ADMIN_EMAILS").pipe(Config.orElse(() => adminList))
          : adminList,
      ),
    );
    if (adminEmails.length === 0) {
      return yield* Effect.die(new Error("ADMIN_EMAILS must name at least one email address"));
    }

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

    /** `admit`, for a user whose sign-in must be the bound Google account. */
    const admitUser = (userId: string, email: string, emailVerified: boolean) =>
      Effect.gen(function* () {
        const entry = yield* admit(email, emailVerified);
        if (!entry) return null;
        return (yield* holdsApproval(userId, email).pipe(Effect.orDie)) ? entry : null;
      });

    // A key of our own for trying the ID-token checks, which no other stage reads.
    // Asked by stage: while Alchemy plans, `dev` is still the empty module.
    const devJwk =
      stage === "dev" ? yield* Config.String("DEV_GOOGLE_JWK").pipe(Config.withDefault("")) : "";
    const idToken = {
      clientId: googleClientId,
      appAudiences,
      publicOrigin: origin,
      keys: dev ? dev.idTokenKeys(devJwk, googleKeys) : googleKeys,
      keep: (hash: string, expiresAt: number) =>
        sql.runPromise(Effect.orDie(keepNonce(hash, expiresAt))),
      take: (hash: string) => sql.runPromise(Effect.orDie(takeNonce(hash))),
    };

    // Alchemy generates and keeps the signing secret.
    const betterAuth = yield* BetterAuth(
      authOptions({
        publicOrigin: origin,
        googleClientId,
        googleClientSecret: Redacted.value(googleClientSecret),
        isAllowed: (email, emailVerified) =>
          sql.runPromise(admit(email, emailVerified)).then((entry) => entry !== null),
        claimApproval: (identity) => sql.runPromise(Effect.orDie(claimApproval(identity))),
        noticeEmailChange: (identity) => sql.runPromise(Effect.orDie(noticeEmailChange(identity))),
        mayHaveSession: (userId, email, emailVerified) =>
          sql.runPromise(admitUser(userId, email, emailVerified)).then((entry) => entry !== null),
        verifyIdToken: verifyIdToken(idToken),
        plugins: [
          googleNonce(idToken),
          appHandoff({
            publicOrigin: origin,
            keep: (codeHash, handoff) =>
              sql.runPromise(Effect.orDie(keepHandoff(codeHash, handoff))),
            take: (codeHash) => sql.runPromise(Effect.orDie(takeHandoff(codeHash))),
            signInPage: dev?.appSignInPage ?? null,
          }),
          ...(dev ? [dev.plugin] : []),
        ],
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
      const run = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
        Effect.promise(() => sql.runPromise(Effect.orDie(effect)));
      yield* run(syncEnvAdmins(adminEmails));
      if (dev) yield* run(dev.seed);
      const counts = yield* run(bindingCounts());
      yield* Effect.logInfo(
        `approvals bound to a Google account: ${counts?.bound}, not yet: ${counts?.unbound}, ` +
          `users signed up without a binding: ${counts?.without}`,
      );

      /** The sign-in behind these headers, if its owner is still welcome. */
      const signedIn = (headers: Array<[string, string]>) =>
        Effect.gen(function* () {
          const session = yield* betterAuth.getSession(new Headers(headers)).pipe(Effect.orDie);
          if (!session) return null;
          const { user } = session;
          const entry = yield* Effect.promise(() =>
            sql.runPromise(admitUser(user.id, user.email, user.emailVerified)),
          );
          return entry ? { user, entry, session: session.session } : null;
        });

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
            const found = yield* signedIn(headers);
            if (!found) return null;
            const { user, entry, session } = found;
            yield* run(markSeen(entry.email));
            const signedInAt = new Date(session.createdAt).getTime();
            const member: Member = {
              userId: user.id,
              email: entry.email,
              name: user.name,
              isServerAdmin: entry.isServerAdmin,
              householdId: entry.householdId,
              signedInAt,
              signInAgeSeconds: Math.max(0, Math.round((Date.now() - signedInAt) / 1000)),
              locale: yield* run(readLocale(entry.email)),
            };
            return member;
          }),
        saveLocale: (email: string, locale: Locale) => run(saveLocale(email, locale)),

        createPairingCode: (householdId: string, createdBy: string) =>
          run(Devices.createPairingCode(householdId, createdBy)),
        claimPairingCode: (request: PairRequest, source: string) =>
          run(
            Devices.claimPairingCode(
              request.code,
              { name: request.name, platform: request.platform },
              source,
            ),
          ),
        createOwnDevice: (
          headers: Array<[string, string]>,
          householdId: string,
          device: NewDevice,
        ) =>
          Effect.gen(function* () {
            const found = yield* signedIn(headers);
            if (found?.entry.householdId !== householdId) return null;
            return yield* run(Devices.createOwnDevice(householdId, found.session.id, device));
          }),
        findDevice: (token: string) => run(Devices.findDevice(token)),
        forgetDevice: (token: string) => run(Devices.forgetDevice(token)),
        listDevices: (headers: Array<[string, string]>, householdId: string) =>
          Effect.gen(function* () {
            const found = yield* signedIn(headers);
            return yield* run(Devices.listDevices(householdId, found?.session.id ?? null));
          }),
        renameDevice: (householdId: string, deviceId: string, name: string) =>
          run(Devices.renameDevice(householdId, deviceId, name)),
        revokeDevice: (householdId: string, deviceId: string) =>
          run(Devices.revokeDevice(householdId, deviceId)),

        createHousehold: (email: string) => run(ensureOwnHousehold(email)),

        // The dashboard. The caller has already checked that `actor` is a
        // server admin.
        adminUsers: () => run(Admin.listUsers()),
        addUser: (actor: string, email: string, householdId: string | null) =>
          run(Admin.addUser(actor, email, householdId)),
        suspendUser: (actor: string, email: string) => run(Admin.suspend(actor, email)),
        reactivateUser: (actor: string, email: string) => run(Admin.reactivate(actor, email)),
        signOutUser: (actor: string, email: string) => run(Admin.signOutEverywhere(actor, email)),
        removeUser: (actor: string, email: string) => run(Admin.removeUser(actor, email)),
        setAdmin: (actor: string, email: string, admin: boolean) =>
          run(Admin.setAdmin(actor, email, admin)),
        assignHousehold: (actor: string, email: string, householdId: string | null) =>
          run(Admin.assignHousehold(actor, email, householdId)),
        households: () => run(Admin.listHouseholds()),
        addHousehold: (actor: string, name: string) => run(Admin.addHousehold(actor, name)),
        renameHousehold: (actor: string, id: string, name: string) =>
          run(Admin.renameHousehold(actor, id, name)),
        audit: (actor: string, action: string, target: string, detail: string | null) =>
          run(Audit.audit(actor, action, target, detail)),
        auditHourly: (actor: string, action: string, target: string, detail: string | null) =>
          run(Audit.auditHourly(actor, action, target, detail)),
        auditPage: (filter: Audit.AuditFilter) => run(Audit.auditPage(filter)),

        /** Reaching this proves storage opened and migrations ran. */
        ping: () => Effect.succeed(true),
      };
    });
    // A missing setting stops the deploy.
  }).pipe(Effect.orDie),
) {}

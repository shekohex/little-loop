import * as Workerd from "@alchemy.run/workerd";
import * as Alchemy from "alchemy";
import type { RuntimeContext } from "alchemy/RuntimeContext";
import * as Effect from "effect/Effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import * as Layer from "effect/Layer";
import { apiLayer } from "./api.ts";
import { AuthStore } from "./auth/store.ts";
import { Pool } from "./cluster.ts";
import { publicOrigin } from "./config.ts";
import { HouseholdLibrary } from "./library/object.ts";
import { Media } from "./media/bucket.ts";
import { makeMediaRoute } from "./media/route.ts";

const devSignIn = {
  name: "littleloop-dev-sign-in",
  resolveId: (id: string) =>
    id === "#dev-auth" ? `${import.meta.dirname}/auth/dev/on.ts` : undefined,
};

/**
 * The whole server: API, auth, private media and the exported web client, on
 * one origin.
 */
export default class Server extends Workerd.Worker<Server>()(
  "Server",
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    return {
      main: import.meta.url,
      name: "little-loop",
      // Published on the Docker host. Only read while deploying.
      port: Number(globalThis.process?.env?.LITTLELOOP_PORT ?? 8787),
      compatibility: { date: "2026-11-17" },
      assets: {
        directory: "../client/dist",
        notFoundHandling: "single-page-application" as const,
        runWorkerFirst: ["/api/*", "/health"],
      },
      // The only way the development sign-in gets into a bundle. Every other
      // stage resolves `#dev-auth` to the empty module (package.json imports).
      // A plugin, not `resolve.alias`: the bundler writes its defaults into a
      // `resolve` object, which Alchemy then reads as a change on every pass.
      build: stage === "dev" ? { input: { plugins: [devSignIn] } } : undefined,
    };
  }),
  Effect.gen(function* () {
    const authStores = yield* AuthStore;
    const libraries = yield* HouseholdLibrary;
    const bucket = yield* Workerd.R2.ReadWriteBucket(Media);
    const origin = yield* publicOrigin;

    // Calls into the Durable Objects need `RuntimeContext`, which is on every
    // request's fiber but which the API layer's types cannot carry through.
    const call = <A, E>(effect: Effect.Effect<A, E, RuntimeContext>) =>
      Effect.orDie(effect) as Effect.Effect<A>;

    const auth = () => authStores.getByName("auth");
    const library = (householdId: string) => libraries.getByName(householdId);
    const member = Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      return yield* call(
        auth().getMember(Object.entries(request.headers) as Array<[string, string]>),
      );
    });

    const api = yield* HttpRouter.toHttpEffect(
      apiLayer({
        member,
        ready: Effect.suspend(() => call(auth().ping())),
        createHousehold: (email) => call(auth().createHousehold(email)),
        household: (id) => call(library(id).household(id)),
        saveChild: (id, profile) => call(library(id).saveChild(id, profile)),
        albums: (id) => call(library(id).albums()),
        adults: Effect.suspend(() => call(auth().listAdults())),
        audit: Effect.suspend(() => call(auth().listAudit())),
        assignHousehold: (actor, email, householdId) =>
          call(auth().assignHousehold(actor, email, householdId)),
      }),
    );

    const serveMedia = makeMediaRoute({
      bucket,
      member,
      library: {
        find: (id, media) => call(library(id).findMedia(media)),
        put: (id, media) => call(library(id).putMedia(media)),
      },
    });

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const { pathname } = new URL(request.url, origin);

        // Better Auth runs inside its store and applies its own origin checks.
        if (pathname.startsWith("/api/auth/")) return yield* auth().fetch(request);

        // Cookies are `SameSite=Lax`, which still trusts sibling subdomains, so
        // state changes from a browser must come from our own origin.
        const read = request.method === "GET" || request.method === "HEAD";
        if (!read && request.headers.origin !== undefined && request.headers.origin !== origin) {
          return HttpServerResponse.empty({ status: 403 });
        }

        const media = /^\/api\/media\/([A-Za-z0-9_-]+)$/.exec(pathname);
        if (media?.[1]) return yield* serveMedia(media[1]);

        return yield* api;
      }).pipe(Effect.orDie),
    };
  }).pipe(Effect.provide(Layer.mergeAll(Pool, Workerd.R2.ReadWriteBucketBinding))),
) {}

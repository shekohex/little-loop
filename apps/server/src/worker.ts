import * as Workerd from "@alchemy.run/workerd";
import {
  type Conflict,
  maxDurationSeconds,
  maxUploadBytes,
  type NoRoom,
  type NotFound,
  type TooManyUploads,
  type UploadRejected,
} from "@littleloop/shared";
import * as Alchemy from "alchemy";
import type { RuntimeContext } from "alchemy/RuntimeContext";
import { WorkerEnvironment } from "alchemy/Workers/WorkerEnvironment";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import * as Layer from "effect/Layer";
import { Pool } from "#pool";
import { makeAdminRoutes } from "./admin/routes.ts";
import { makeStorage } from "./admin/storage.ts";
import { apiLayer } from "./api.ts";
import { appLinkRoute } from "./app-links.ts";
import { AuthStore } from "./auth/store.ts";
import { authBasePath, isUsedAuthRoute } from "./auth/surface.ts";
import { appSignIn, publicOrigin } from "./config.ts";
import { readDeviceToken } from "./devices/credential.ts";
import { makeDeviceRoutes } from "./devices/routes.ts";
import { makeImports } from "./importing/imports.ts";
import { makeSettings } from "./importing/settings.ts";
import { ImporterSettingsKey } from "./importing/settings-key.ts";
import { makeVault } from "./importing/vault.ts";
import { MediaJobs } from "./jobs/object.ts";
import { HouseholdLibrary } from "./library/object.ts";
import {
  type Auth,
  type Bucket,
  client,
  type Jobs,
  type Library,
  type MediaBackend,
} from "./media/backend.ts";
import { Media } from "./media/bucket.ts";
import { makeProcessorRoute } from "./media/processor-route.ts";
import { makeMediaRoute, makePreviewRoute, mediaPath, previewPath } from "./media/serve.ts";
import { makeThumbnails } from "./media/thumbnails.ts";
import { ProcessorToken } from "./media/token.ts";
import { makeUploads } from "./media/uploads.ts";
import { makeSprites } from "./sprites/packs.ts";
import { makeSpriteRoute, spritePath } from "./sprites/routes.ts";
import { makeTransport } from "./transport.ts";

/**
 * What these answers say is private, and the Android HTTP client writes to disk
 * whatever it is not told to forget, where a revoked device would keep it.
 */
const unstored = (response: HttpServerResponse.HttpServerResponse) =>
  response.headers["cache-control"]
    ? response
    : HttpServerResponse.setHeader(response, "Cache-Control", "no-store");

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
        // Every request, so plain HTTP is turned to HTTPS for pages too. The
        // Worker hands the files' own paths back to the asset service.
        runWorkerFirst: true,
      },
      // The only way the development sign-in gets into a bundle. Every other
      // stage resolves `#dev-auth` to the empty module (package.json imports).
      // A tsconfig path, so the setting is one plain string. Alchemy replays it
      // from its saved state (a plugin's functions are lost there), and the
      // bundler writes its defaults into a `resolve` object, which Alchemy then
      // reads as a change on every pass, for ever.
      build:
        stage === "dev"
          ? { input: { tsconfig: `${import.meta.dirname}/../tsconfig.dev-stage.json` } }
          : undefined,
    };
  }),
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const authStores = yield* AuthStore;
    const libraries = yield* HouseholdLibrary;
    const queues = yield* MediaJobs;
    // The binding's own types ask for `RuntimeContext`, as in `client`.
    const bucket = (yield* Workerd.R2.ReadWriteBucket(Media)) as unknown as Bucket;
    const origin = yield* publicOrigin;
    const appSignInSettings = yield* appSignIn;
    const token = yield* (yield* ProcessorToken).text;
    const settingsKey = yield* (yield* ImporterSettingsKey).text;
    // How old a stored file must be before it can be called an orphan.
    const orphanGraceSeconds = yield* Config.Number("ORPHAN_GRACE_SECONDS").pipe(
      Config.withDefault(60 * 60),
    );
    // How long an upload may sit without a new part before it is thrown away.
    const abandonAfterSeconds = yield* Config.Number("UPLOAD_IDLE_SECONDS").pipe(
      Config.withDefault(6 * 60 * 60),
    );

    // What an imported video may weigh and last, and how long fetching it may take.
    const importBounds = {
      maxBytes: yield* Config.Number("IMPORT_MAX_BYTES").pipe(Config.withDefault(maxUploadBytes)),
      maxDurationSeconds: yield* Config.Number("IMPORT_MAX_SECONDS").pipe(
        Config.withDefault(maxDurationSeconds),
      ),
      wallSeconds: yield* Config.Number("IMPORT_WALL_SECONDS").pipe(Config.withDefault(15 * 60)),
    };
    // Plain files from named hosts, to try the downloader's guard. `dev` only.
    const devHosts =
      stage === "dev"
        ? (yield* Config.String("IMPORT_DEV_HOSTS").pipe(Config.withDefault("")))
            .split(",")
            .map((host) => host.trim())
            .filter(Boolean)
        : [];

    // The exported web app, with the headers in its `_headers` file.
    const env = yield* WorkerEnvironment;
    const host = yield* Workerd.Worker;
    if (!(globalThis as { __ALCHEMY_RUNTIME__?: boolean }).__ALCHEMY_RUNTIME__) {
      yield* host.bind`Assets`({ bindings: [{ type: "assets", name: "ASSETS" }] });
    }
    const asset = (request: Request) =>
      Effect.promise(async () =>
        HttpServerResponse.raw(
          await (env as unknown as { ASSETS: { fetch: typeof fetch } }).ASSETS.fetch(request),
        ),
      );

    const call = <A, E>(effect: Effect.Effect<A, E, RuntimeContext>) =>
      Effect.orDie(effect) as Effect.Effect<A>;

    const auth = () => authStores.getByName("auth");
    const library = (householdId: string): Library =>
      client(() => libraries.getByName(householdId));
    const jobs: Jobs = client(() => queues.getByName("media"));
    const headersOf = (request: HttpServerRequest.HttpServerRequest) =>
      Object.entries(request.headers) as Array<[string, string]>;
    const member = Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      return yield* call(auth().getMember(headersOf(request)));
    });
    const findDevice = (token: string) => call(auth().findDevice(token));
    const device = Effect.gen(function* () {
      const credential = readDeviceToken(yield* HttpServerRequest.HttpServerRequest);
      return credential ? yield* findDevice(credential.token) : null;
    });

    const media: MediaBackend = { bucket, library, jobs };
    const uploads = makeUploads(media, abandonAfterSeconds * 1000);
    const thumbnails = makeThumbnails(media);
    const serveMedia = makeMediaRoute(media, member, device);
    const deviceRoutes = makeDeviceRoutes(origin, {
      member,
      claim: (request, source) => call(auth().claimPairingCode(request, source)),
      createOwn: (headers, householdId, input) =>
        call(auth().createOwnDevice(headers, householdId, input)),
      find: findDevice,
      forget: (token) => call(auth().forgetDevice(token)),
    });
    const imports = makeImports(media, devHosts);
    const servePreview = makePreviewRoute(media, member);
    const settings = makeSettings(jobs, makeVault(settingsKey));
    const sprites = makeSprites(media);
    const serveSprites = makeSpriteRoute(media, sprites, member, device);
    const accounts: Auth = client(auth);
    const storage = makeStorage(media, orphanGraceSeconds);
    // Old enough that nothing still working on a file could be meant by it.
    const reconcile = Effect.gen(function* () {
      const everyMs = Math.min(10 * 60, orphanGraceSeconds) * 1000;
      if (!(yield* jobs.reconcileTurn(everyMs))) return;
      yield* jobs.sweepSpriteUploads(Date.now() - 10 * 60_000);
      yield* uploads.reconcile(Date.now() - orphanGraceSeconds * 1000);
      yield* storage.sweepTemporary();
    }).pipe(Effect.catchCause((cause) => Effect.logError("reconciliation failed", cause)));
    const processor = makeProcessorRoute(
      media,
      uploads,
      imports,
      settings,
      sprites,
      importBounds,
      token,
      reconcile,
    );
    const adminRoutes = makeAdminRoutes({ member, auth: accounts, media, settings, sprites });

    const api = yield* HttpRouter.toHttpEffect(
      apiLayer({
        appSignIn: appSignInSettings,
        member,
        device,
        saveLocale: (email, locale) => call(auth().saveLocale(email, locale)),
        pairingCode: (householdId, createdBy) =>
          call(auth().createPairingCode(householdId, createdBy)),
        devices: (householdId) =>
          Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) =>
            call(auth().listDevices(headersOf(request), householdId)),
          ),
        renameDevice: (householdId, deviceId, name) =>
          call(auth().renameDevice(householdId, deviceId, name)),
        revokeDevice: (householdId, deviceId) => call(auth().revokeDevice(householdId, deviceId)),
        ready: Effect.suspend(() => call(auth().ping())),
        createHousehold: (email) => call(auth().createHousehold(email)),
        household: (id) => library(id).household(id),
        saveChild: (id, profile) => library(id).saveChild(id, profile),
        library,
        uploads,
        imports,
        admin: {
          auth: accounts,
          media,
          uploads,
          imports,
          storage,
          settings,
          sprites,
        },
      }),
    );

    /**
     * The two requests whose body is a file: a part of an upload, and a new
     * thumbnail. The session and household are checked like any API request.
     */
    const receive = (url: URL) =>
      Effect.gen(function* () {
        const part = /^\/api\/households\/([\w-]+)\/uploads\/([\w-]+)\/parts\/(\d{1,5})$/.exec(
          url.pathname,
        );
        const thumbnail = /^\/api\/households\/([\w-]+)\/videos\/([\w-]+)\/thumbnail$/.exec(
          url.pathname,
        );
        const [, householdId, videoId, partNumber] = part ?? thumbnail ?? [];
        if (!householdId || !videoId) return null;

        const request = yield* HttpServerRequest.HttpServerRequest;
        const caller = yield* member;
        if (!caller) return HttpServerResponse.empty({ status: 401 });
        if (caller.householdId !== householdId) return HttpServerResponse.empty({ status: 404 });

        const length = Number(request.headers["content-length"] ?? Number.NaN);
        const body = Effect.promise(async () => {
          return new Uint8Array(await (request.source as Request).arrayBuffer());
        });
        const handled: Effect.Effect<
          HttpServerResponse.HttpServerResponse,
          NotFound | Conflict | UploadRejected | NoRoom | TooManyUploads
        > =
          part && request.method === "PUT"
            ? uploads
                .part(householdId, videoId, Number(partNumber), length, body)
                .pipe(Effect.as(HttpServerResponse.empty({ status: 204 })))
            : thumbnail && request.method === "PUT"
              ? thumbnails
                  .replace(householdId, videoId, length, body)
                  .pipe(Effect.map((video) => HttpServerResponse.jsonUnsafe(video)))
              : thumbnail && request.method === "DELETE"
                ? thumbnails
                    .reset(householdId, videoId)
                    .pipe(Effect.map((video) => HttpServerResponse.jsonUnsafe(video)))
                : Effect.succeed(HttpServerResponse.empty({ status: 405 }));
        // The same error bodies and statuses the API gives.
        return yield* handled.pipe(
          Effect.catchTags({
            NotFound: (error) =>
              Effect.succeed(HttpServerResponse.jsonUnsafe(error, { status: 404 })),
            Conflict: (error) =>
              Effect.succeed(HttpServerResponse.jsonUnsafe(error, { status: 409 })),
            UploadRejected: (error) =>
              Effect.succeed(HttpServerResponse.jsonUnsafe(error, { status: 422 })),
            NoRoom: (error) =>
              Effect.succeed(HttpServerResponse.jsonUnsafe(error, { status: 507 })),
            TooManyUploads: (error) =>
              Effect.succeed(HttpServerResponse.jsonUnsafe(error, { status: 429 })),
          }),
        );
      });

    const transport = makeTransport(origin);

    /** The paths the server answers itself. Anything else is the web app's. */
    const serverPath = (pathname: string) => pathname.startsWith("/api/") || pathname === "/health";

    const route = (url: URL) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const { pathname } = url;

        const appLink = appLinkRoute(stage, url);
        if (appLink) return appLink;
        if (!serverPath(pathname)) return yield* asset(request.source as Request);
        // Better Auth runs inside its store and applies its own origin checks.
        if (pathname.startsWith(`${authBasePath}/`)) {
          if (!isUsedAuthRoute(stage, request.method, pathname)) {
            return unstored(HttpServerResponse.empty({ status: 404 }));
          }
          return unstored(yield* auth().fetch(request));
        }
        if (pathname.startsWith("/api/internal/")) return yield* processor(url);

        // Cookies are `SameSite=Lax`, which still trusts sibling subdomains, so
        // state changes from a browser must come from our own origin.
        const read = request.method === "GET" || request.method === "HEAD";
        if (!read && request.headers.origin !== undefined && request.headers.origin !== origin) {
          return HttpServerResponse.empty({ status: 403 });
        }

        const preview = previewPath(pathname);
        if (preview) return yield* servePreview(preview);
        const wanted = mediaPath(pathname);
        if (wanted) return yield* serveMedia(wanted);
        const sprite = spritePath(pathname);
        if (sprite) return yield* serveSprites(sprite);

        return unstored(
          (yield* adminRoutes(url)) ??
            (yield* deviceRoutes(url)) ??
            (yield* receive(url)) ??
            (yield* api),
        );
      });

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const url = new URL(request.url, origin);
        return transport.upgrade(request.headers, url) ?? transport.mark(yield* route(url));
      }).pipe(Effect.orDie),
    };
  }).pipe(Effect.provide(Layer.mergeAll(Pool, Workerd.R2.ReadWriteBucketBinding))),
) {}

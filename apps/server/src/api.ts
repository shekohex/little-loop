import {
  AdminAuthentication,
  Authentication,
  type ChildProfile,
  Conflict,
  CurrentDevice,
  CurrentMember,
  CurrentUnlocker,
  type Device,
  DeviceAuthentication,
  type DeviceSession,
  Forbidden,
  type Household,
  LittleLoopApi,
  type Member,
  NotFound,
  type PairingCode,
  type ServerInfo,
  serverApiVersion,
  serverName,
  serverVersion,
  Unauthorized,
  UnlockAuthentication,
} from "@littleloop/shared";
import { defaultLocale, type Locale } from "@littleloop/shared/locale";
import * as Effect from "effect/Effect";
import { HttpServer, type HttpServerRequest } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import * as Layer from "effect/Layer";
import { type AdminBackend, adminGroup } from "./admin/api.ts";
import type { Imports } from "./importing/imports.ts";
import type { Library } from "./media/backend.ts";
import type { Uploads } from "./media/uploads.ts";

/** What the API needs from the Durable Objects and the media features. */
export interface ApiBackend {
  readonly appSignIn: NonNullable<ServerInfo["appSignIn"]>;
  readonly member: Effect.Effect<Member | null, never, HttpServerRequest.HttpServerRequest>;
  readonly device: Effect.Effect<DeviceSession | null, never, HttpServerRequest.HttpServerRequest>;
  readonly saveLocale: (email: string, locale: Locale) => Effect.Effect<unknown>;
  readonly pairingCode: (householdId: string, createdBy: string) => Effect.Effect<PairingCode>;
  readonly devices: (
    householdId: string,
  ) => Effect.Effect<ReadonlyArray<Device>, never, HttpServerRequest.HttpServerRequest>;
  readonly renameDevice: (
    householdId: string,
    deviceId: string,
    name: string,
  ) => Effect.Effect<boolean>;
  readonly revokeDevice: (householdId: string, deviceId: string) => Effect.Effect<boolean>;
  readonly ready: Effect.Effect<unknown>;
  readonly createHousehold: (email: string) => Effect.Effect<string>;
  readonly household: (householdId: string) => Effect.Effect<Household>;
  readonly saveChild: (
    householdId: string,
    profile: ChildProfile | null,
  ) => Effect.Effect<Household>;
  readonly library: (householdId: string) => Library;
  readonly uploads: Uploads;
  readonly imports: Imports;
  readonly admin: AdminBackend;
}

/**
 * The only way a household id from a request becomes usable: it has to be the
 * caller's own. Anyone else's looks exactly like one that does not exist, and
 * being a server administrator changes nothing here.
 */
const ownHousehold = (householdId: string) =>
  Effect.gen(function* () {
    const member = yield* CurrentMember;
    if (member.householdId !== householdId) return yield* new NotFound();
    return householdId;
  });

const found = <A>(result: A | null) =>
  result === null ? Effect.fail(new NotFound()) : Effect.succeed(result);

/** The library's own words for a missing thing or a refused change. */
const changed = <A extends object>(
  result: A | "not-found" | "not-ready" | "order-mismatch" | "title-required",
): Effect.Effect<A, NotFound | Conflict> =>
  typeof result !== "string"
    ? Effect.succeed(result)
    : result === "not-found"
      ? Effect.fail(new NotFound())
      : Effect.fail(new Conflict({ reason: result }));

export const apiLayer = (backend: ApiBackend) => {
  const authentication = Layer.succeed(Authentication)((httpEffect) =>
    Effect.gen(function* () {
      const member = yield* backend.member;
      if (!member) return yield* new Unauthorized();
      return yield* Effect.provideService(httpEffect, CurrentMember, member);
    }),
  );

  const deviceAuthentication = Layer.succeed(DeviceAuthentication)((httpEffect) =>
    Effect.gen(function* () {
      const device = yield* backend.device;
      if (!device) return yield* new Unauthorized();
      return yield* Effect.provideService(httpEffect, CurrentDevice, device);
    }),
  );

  const unlockAuthentication = Layer.succeed(UnlockAuthentication)((httpEffect) =>
    Effect.gen(function* () {
      const member = yield* backend.member;
      const device = member ? null : yield* backend.device;
      const unlocker = member
        ? { householdId: member.householdId, mark: member.userId }
        : device && { householdId: device.householdId, mark: `device:${device.deviceId}` };
      if (!unlocker) return yield* new Unauthorized();
      return yield* Effect.provideService(httpEffect, CurrentUnlocker, unlocker);
    }),
  );

  const adminAuthentication = Layer.succeed(AdminAuthentication)((httpEffect) =>
    Effect.gen(function* () {
      const member = yield* backend.member;
      if (!member) return yield* new Unauthorized();
      if (!member.isServerAdmin) return yield* new Forbidden();
      return yield* Effect.provideService(httpEffect, CurrentMember, member);
    }),
  );

  const system = HttpApiBuilder.group(LittleLoopApi, "system", (handlers) =>
    handlers
      .handle("health", () => Effect.as(backend.ready, { status: "ok" as const }))
      .handle("serverInfo", () =>
        Effect.succeed({
          name: serverName,
          version: serverVersion,
          apiVersion: serverApiVersion,
          appSignIn: backend.appSignIn,
        }),
      ),
  );

  const session = HttpApiBuilder.group(LittleLoopApi, "session", (handlers) =>
    handlers
      .handle("me", () => CurrentMember)
      .handle("saveLocale", ({ payload }) =>
        Effect.flatMap(CurrentMember, (member) =>
          Effect.asVoid(backend.saveLocale(member.email, payload.locale)),
        ),
      ),
  );

  /** The household named, if it is the caller's own. */
  const unlocker = (householdId: string) =>
    Effect.gen(function* () {
      const found = yield* CurrentUnlocker;
      if (found.householdId !== householdId) return yield* new NotFound();
      return { mark: found.mark, library: backend.library(householdId) };
    });

  const unlock = HttpApiBuilder.group(LittleLoopApi, "unlock", (handlers) =>
    handlers
      .handle("entitlement", ({ params }) =>
        Effect.flatMap(unlocker(params.householdId), ({ mark, library }) =>
          library.entitlement(mark),
        ),
      )
      .handle("saveEntitlement", ({ params, payload }) =>
        Effect.flatMap(unlocker(params.householdId), ({ mark, library }) =>
          library.saveEntitlement(mark, payload.unlocked),
        ),
      ),
  );

  const done = (ok: boolean) => (ok ? Effect.void : Effect.fail(new NotFound()));

  const devices = HttpApiBuilder.group(LittleLoopApi, "devices", (handlers) =>
    handlers
      .handle("pairingCode", ({ params }) =>
        Effect.gen(function* () {
          const id = yield* ownHousehold(params.householdId);
          const { email } = yield* CurrentMember;
          return yield* backend.pairingCode(id, email);
        }),
      )
      .handle("list", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), backend.devices),
      )
      .handle("rename", ({ params, payload }) =>
        ownHousehold(params.householdId).pipe(
          Effect.flatMap((id) => backend.renameDevice(id, params.deviceId, payload.name)),
          Effect.flatMap(done),
        ),
      )
      .handle("revoke", ({ params }) =>
        ownHousehold(params.householdId).pipe(
          Effect.flatMap((id) => backend.revokeDevice(id, params.deviceId)),
          Effect.flatMap(done),
        ),
      ),
  );

  const household = HttpApiBuilder.group(LittleLoopApi, "household", (handlers) =>
    handlers
      .handle("create", () =>
        Effect.flatMap(CurrentMember, (member) =>
          Effect.flatMap(backend.createHousehold(member.email), backend.household),
        ),
      )
      .handle("read", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), backend.household),
      )
      .handle("saveChild", ({ params, payload }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.saveChild(id, payload.profile),
        ),
      )
      .handle("children", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) => backend.library(id).children()),
      )
      .handle("addChild", ({ params, payload }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.library(id).addChild(id, payload),
        ),
      )
      .handle("updateChild", ({ params, payload }) =>
        ownHousehold(params.householdId).pipe(
          Effect.flatMap((id) => backend.library(id).updateChild(params.childId, payload)),
          Effect.flatMap(found),
        ),
      )
      .handle("removeChild", ({ params }) =>
        ownHousehold(params.householdId).pipe(
          Effect.flatMap((id) => backend.library(id).removeChild(params.childId)),
          Effect.flatMap((removed) => (removed ? Effect.void : Effect.fail(new NotFound()))),
        ),
      )
      .handle("overview", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) => backend.library(id).overview()),
      )
      .handle("motion", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) => backend.library(id).motion(id)),
      )
      .handle("saveMotion", ({ params, payload }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.library(id).saveMotion(id, payload),
        ),
      ),
  );

  /** The caller's own library, or 404. */
  const library = (householdId: string) => Effect.map(ownHousehold(householdId), backend.library);

  const videos = HttpApiBuilder.group(LittleLoopApi, "videos", (handlers) =>
    handlers
      .handle("list", ({ params }) =>
        Effect.flatMap(library(params.householdId), (own) => own.videos()),
      )
      .handle("known", ({ params, payload }) =>
        Effect.flatMap(library(params.householdId), (own) => own.known(payload.fingerprints)),
      )
      .handle("read", ({ params }) =>
        library(params.householdId).pipe(
          Effect.flatMap((own) => own.video(params.videoId)),
          Effect.flatMap(found),
        ),
      )
      .handle("update", ({ params, payload }) =>
        library(params.householdId).pipe(
          Effect.flatMap((own) => own.updateVideo(params.videoId, payload)),
          Effect.flatMap(found),
        ),
      )
      .handle("publish", ({ params, payload }) =>
        library(params.householdId).pipe(
          Effect.flatMap((own) =>
            own.publishVideo(params.videoId, payload.albumKeys, payload.contentLanguage),
          ),
          Effect.flatMap(changed),
        ),
      )
      .handle("unpublish", ({ params }) =>
        library(params.householdId).pipe(
          Effect.flatMap((own) => own.unpublishVideo(params.videoId)),
          Effect.flatMap(changed),
        ),
      )
      .handle("hide", ({ params }) =>
        library(params.householdId).pipe(
          Effect.flatMap((own) => own.hideVideo(params.videoId)),
          Effect.flatMap(changed),
        ),
      )
      .handle("destroy", ({ params, query }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.uploads.remove(id, params.videoId, query.confirm),
        ),
      ),
  );

  const uploads = HttpApiBuilder.group(LittleLoopApi, "uploads", (handlers) =>
    handlers
      .handle("start", ({ params, payload }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.uploads.start(id, payload),
        ),
      )
      .handle("status", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.uploads.status(id, params.videoId),
        ),
      )
      .handle("complete", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.uploads.complete(id, params.videoId),
        ),
      )
      .handle("cancel", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.uploads.cancel(id, params.videoId),
        ),
      ),
  );

  const imports = HttpApiBuilder.group(LittleLoopApi, "imports", (handlers) =>
    handlers
      .handle("list", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) => backend.imports.list(id)),
      )
      .handle("create", ({ params, payload }) =>
        Effect.gen(function* () {
          const id = yield* ownHousehold(params.householdId);
          const { locale } = yield* CurrentMember;
          // The draft's spoken language starts as the parent's; publishing asks again.
          return yield* backend.imports.create(id, payload.url, locale ?? defaultLocale);
        }),
      )
      .handle("read", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.imports.read(id, params.importId),
        ),
      )
      .handle("start", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.imports.start(id, params.importId),
        ),
      )
      .handle("retry", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.imports.retry(id, params.importId),
        ),
      )
      .handle("discard", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.imports.discard(id, params.importId),
        ),
      ),
  );

  const albums = HttpApiBuilder.group(LittleLoopApi, "albums", (handlers) =>
    handlers
      .handle("list", ({ params }) =>
        Effect.flatMap(library(params.householdId), (own) => own.albums()),
      )
      .handle("create", ({ params, payload }) =>
        library(params.householdId).pipe(
          Effect.flatMap((own) => own.createAlbum(payload)),
          Effect.flatMap(changed),
        ),
      )
      .handle("read", ({ params }) =>
        library(params.householdId).pipe(
          Effect.flatMap((own) => own.album(params.albumKey)),
          Effect.flatMap(found),
        ),
      )
      .handle("update", ({ params, payload }) =>
        library(params.householdId).pipe(
          Effect.flatMap((own) => own.updateAlbum(params.albumKey, payload)),
          Effect.flatMap(changed),
        ),
      )
      .handle("audience", ({ params }) =>
        Effect.flatMap(library(params.householdId), (own) => own.audience()),
      )
      .handle("saveAudience", ({ params, payload }) =>
        library(params.householdId).pipe(
          Effect.flatMap((own) => own.saveAudience(params.albumKey, payload.childIds)),
          Effect.flatMap(found),
          Effect.asVoid,
        ),
      )
      .handle("destroy", ({ params }) =>
        library(params.householdId).pipe(
          Effect.flatMap((own) => own.deleteAlbum(params.albumKey)),
          Effect.flatMap(found),
          Effect.asVoid,
        ),
      )
      .handle("reorder", ({ params, payload }) =>
        library(params.householdId).pipe(
          Effect.flatMap((own) => own.reorderAlbum(params.albumKey, payload.videoIds)),
          Effect.flatMap(changed),
        ),
      )
      .handle("removeVideo", ({ params }) =>
        library(params.householdId).pipe(
          Effect.flatMap((own) => own.removeFromAlbum(params.albumKey, params.videoId)),
          Effect.flatMap(found),
        ),
      ),
  );

  const child = HttpApiBuilder.group(LittleLoopApi, "child", (handlers) =>
    handlers
      .handle("feed", ({ query }) =>
        Effect.flatMap(CurrentDevice, ({ householdId }) =>
          backend.library(householdId).childFeed(query.child ?? null),
        ),
      )
      .handle("children", () =>
        Effect.flatMap(CurrentDevice, ({ householdId }) => backend.library(householdId).children()),
      )
      .handle("motion", () =>
        Effect.flatMap(CurrentDevice, ({ householdId }) =>
          backend.library(householdId).motion(householdId),
        ),
      ),
  );

  return HttpApiBuilder.layer(LittleLoopApi).pipe(
    Layer.provide([
      system,
      session,
      household,
      unlock,
      videos,
      uploads,
      imports,
      albums,
      child,
      devices,
      adminGroup(backend.admin),
    ]),
    Layer.provide([
      authentication,
      deviceAuthentication,
      adminAuthentication,
      unlockAuthentication,
    ]),
    Layer.provide(HttpServer.layerServices),
  );
};

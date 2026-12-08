/**
 * The dashboard's handlers. The group's middleware has already established that
 * the caller is a server administrator; every change is audited here or in the
 * auth store beside the change itself.
 */
import {
  type AdminHousehold,
  AdminRefused,
  CurrentMember,
  LittleLoopApi,
  NotFound,
  serverVersion,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { HttpApiBuilder } from "effect/http-api";
import type { HouseholdRecord, Refused } from "../auth/admin.ts";
import type { Imports } from "../importing/imports.ts";
import type { ImporterSettingsStore } from "../importing/settings.ts";
import type { Auth, MediaBackend } from "../media/backend.ts";
import { stagingKeys } from "../media/keys.ts";
import type { Uploads } from "../media/uploads.ts";
import type { Sprites } from "../sprites/packs.ts";
import type { Storage } from "./storage.ts";

export interface AdminBackend {
  readonly auth: Auth;
  readonly media: MediaBackend;
  readonly uploads: Uploads;
  readonly imports: Imports;
  readonly storage: Storage;
  readonly settings: ImporterSettingsStore;
  readonly sprites: Sprites;
}

/** The processor reports every few seconds; this long without is trouble. */
const silentMs = 60_000;

/** The auth store's word for a refusal, as the API's. */
const answered = <A>(
  result: A | Refused | "not-found",
): Effect.Effect<Exclude<A, string>, NotFound | AdminRefused> => {
  if (typeof result !== "string") return Effect.succeed(result as Exclude<A, string>);
  return result === "not-found"
    ? Effect.fail(new NotFound())
    : Effect.fail(new AdminRefused({ reason: result as Refused }));
};

export const adminGroup = (backend: AdminBackend) => {
  const { auth, media, uploads, imports, storage, settings, sprites } = backend;
  const { library, jobs, bucket } = media;

  const actor = Effect.map(CurrentMember, (member) => member.email);
  const record = (action: string, target: string, detail: string | null = null) =>
    Effect.flatMap(actor, (email) => auth.audit(email, action, target, detail));

  const describe = (household: HouseholdRecord) =>
    Effect.gen(function* () {
      const own = library(household.id);
      const counts = yield* own.overview();
      const { child } = yield* own.household(household.id);
      const room = yield* jobs.room(household.id);
      return {
        id: household.id,
        name: household.name,
        createdAt: household.createdAt,
        parents: household.parents,
        child,
        videos: counts.published + counts.draft + counts.hidden + counts.processing + counts.failed,
        published: counts.published,
        albums: counts.albums,
        storageBytes: counts.storageBytes,
        reservedBytes: room.reservedBytes,
        quotaBytes: room.quotaBytes,
        customQuota: room.customQuota,
        devices: household.devices,
      } satisfies AdminHousehold;
    });

  /**
   * The only way a household id from a request reaches a library: it has to
   * exist, or a typo would create one.
   */
  const known = Effect.fn("admin.known")(function* (householdId: string) {
    const household = (yield* auth.households()).find((entry) => entry.id === householdId);
    return household ?? (yield* new NotFound());
  });

  const householdIds = Effect.map(
    auth.households(),
    (households) => new Set(households.map((household) => household.id)),
  );

  const importDetail = Effect.fn("admin.importDetail")(function* (householdId: string, id: string) {
    return (yield* jobs.adminImport(householdId, id)) ?? (yield* new NotFound());
  });

  const overview = Effect.gen(function* () {
    yield* imports.sweep();
    const users = yield* auth.adminUsers();
    const households = yield* auth.households();
    const libraries = yield* Effect.forEach(
      households,
      (household) => library(household.id).overview(),
      { concurrency: 4 },
    );
    const sum = (key: "published" | "draft" | "hidden" | "processing" | "failed") =>
      libraries.reduce((total, entry) => total + entry[key], 0);
    const processor = yield* jobs.processorStatus();
    const alive = processor !== null && Date.now() - processor.at < silentMs;
    const { imports: summary, recentFailures } = yield* jobs.summary();
    const count = (status: "active" | "invited" | "suspended") =>
      users.filter((user) => user.status === status).length;
    return {
      health: {
        storage: yield* storage.healthy,
        processor: alive,
        decoder: alive && processor.decoder,
        processorSeenAt: processor?.at ?? null,
        version: serverVersion,
      },
      users: { active: count("active"), invited: count("invited"), suspended: count("suspended") },
      households: households.length,
      videos: {
        published: sum("published"),
        draft: sum("draft"),
        hidden: sum("hidden"),
        processing: sum("processing"),
        failed: sum("failed"),
      },
      mediaBytes: libraries.reduce((total, entry) => total + entry.storageBytes, 0),
      disk: processor?.disk ?? null,
      imports: summary,
      recentFailures,
      activity: (yield* auth.auditPage({})).entries.slice(0, 8),
    };
  });

  const storageReport = Effect.gen(function* () {
    const households = yield* auth.households();
    const objects = yield* storage.all();
    const processor = yield* jobs.processorStatus();
    const bytes = (householdId: string, area: "video" | "import") =>
      objects
        .filter((object) => object.householdId === householdId && object.area === area)
        .reduce((total, object) => total + object.bytes, 0);
    return {
      disk: processor?.disk ?? null,
      totalBytes: objects.reduce((total, object) => total + object.bytes, 0),
      households: households.map((household) => ({
        id: household.id,
        name: household.name,
        parents: household.parents.map((parent) => parent.email),
        videoBytes: bytes(household.id, "video"),
        stagingBytes: bytes(household.id, "import"),
      })),
    };
  });

  const changeSettings = (
    change: (email: string) => Effect.Effect<unknown>,
    action: string,
    target: string,
    detail: string | null = null,
  ) =>
    Effect.gen(function* () {
      yield* change(yield* actor);
      yield* record(action, target, detail);
      return yield* settings.status();
    });

  return HttpApiBuilder.group(LittleLoopApi, "admin", (handlers) =>
    handlers
      .handle("overview", () => overview)

      .handle("users", () => auth.adminUsers())
      .handle("addUser", ({ payload }) =>
        Effect.flatMap(actor, (email) =>
          Effect.flatMap(auth.addUser(email, payload.email, payload.householdId), answered),
        ),
      )
      .handle("suspend", ({ payload }) =>
        Effect.flatMap(actor, (email) =>
          Effect.flatMap(auth.suspendUser(email, payload.email), answered),
        ),
      )
      .handle("reactivate", ({ payload }) =>
        Effect.flatMap(actor, (email) =>
          Effect.flatMap(auth.reactivateUser(email, payload.email), answered),
        ),
      )
      .handle("signOut", ({ payload }) =>
        Effect.flatMap(actor, (email) =>
          Effect.flatMap(auth.signOutUser(email, payload.email), answered),
        ),
      )
      .handle("removeUser", ({ payload }) =>
        Effect.gen(function* () {
          const result = yield* auth.removeUser(yield* actor, payload.email);
          if (result === "removed") return;
          yield* answered(result);
        }),
      )
      .handle("setAdmin", ({ payload }) =>
        Effect.flatMap(actor, (email) =>
          Effect.flatMap(auth.setAdmin(email, payload.email, payload.admin), answered),
        ),
      )
      .handle("assignHousehold", ({ payload }) =>
        Effect.flatMap(actor, (email) =>
          Effect.flatMap(auth.assignHousehold(email, payload.email, payload.householdId), answered),
        ),
      )

      .handle("households", () =>
        Effect.flatMap(auth.households(), (households) =>
          Effect.forEach(households, describe, { concurrency: 4 }),
        ),
      )
      .handle("addHousehold", ({ payload }) =>
        Effect.gen(function* () {
          const id = yield* auth.addHousehold(yield* actor, payload.name);
          return yield* Effect.flatMap(Effect.orDie(known(id)), describe);
        }),
      )
      .handle("setQuota", ({ params, payload }) =>
        Effect.gen(function* () {
          yield* known(params.householdId);
          yield* jobs.setQuota(params.householdId, payload.bytes, yield* actor);
          yield* record(
            "set_quota",
            params.householdId,
            payload.bytes === null ? "default" : `${payload.bytes} bytes`,
          );
          return yield* Effect.flatMap(known(params.householdId), describe);
        }),
      )
      .handle("renameHousehold", ({ params, payload }) =>
        Effect.gen(function* () {
          const done = yield* auth.renameHousehold(yield* actor, params.householdId, payload.name);
          if (!done) return yield* new NotFound();
          return yield* Effect.flatMap(known(params.householdId), describe);
        }),
      )
      .handle("library", ({ params }) =>
        Effect.gen(function* () {
          const household = yield* describe(yield* known(params.householdId));
          const own = library(household.id);
          const sources = yield* jobs.importSources(household.id);
          return {
            household,
            albums: yield* own.albums(),
            videos: (yield* own.videos()).map((video) => ({
              ...video,
              source: sources[video.id] ?? null,
            })),
          };
        }),
      )
      .handle("unpublishVideo", ({ params }) =>
        Effect.gen(function* () {
          yield* known(params.householdId);
          const video = yield* library(params.householdId).unpublishVideo(params.videoId);
          if (video === "not-found") return yield* new NotFound();
          if (video === "not-ready") return yield* new AdminRefused({ reason: "not-ready" });
          yield* record(
            "unpublish_video",
            video.id,
            `household ${params.householdId}: ${video.title}`,
          );
          return video;
        }),
      )
      .handle("destroyVideo", ({ params, query }) =>
        Effect.gen(function* () {
          yield* known(params.householdId);
          const video = yield* library(params.householdId).video(params.videoId);
          // Answers with the affected albums until the deletion is confirmed.
          yield* uploads.remove(params.householdId, params.videoId, query.confirm);
          yield* record(
            "delete_video",
            params.videoId,
            `household ${params.householdId}: ${video?.title} (${video?.storedBytes} bytes)`,
          );
        }),
      )
      .handle("destroyAlbum", ({ params }) =>
        Effect.gen(function* () {
          yield* known(params.householdId);
          if (!(yield* library(params.householdId).deleteAlbum(params.albumKey))) {
            return yield* new NotFound();
          }
          yield* record("delete_album", params.albumKey, `household ${params.householdId}`);
        }),
      )
      .handle("removeFromAlbum", ({ params }) =>
        Effect.gen(function* () {
          yield* known(params.householdId);
          const left = yield* library(params.householdId).removeFromAlbum(
            params.albumKey,
            params.videoId,
          );
          if (!left) return yield* new NotFound();
          yield* record(
            "remove_from_album",
            params.videoId,
            `household ${params.householdId}, album ${params.albumKey}`,
          );
        }),
      )

      .handle("imports", ({ query }) => Effect.andThen(imports.sweep(), jobs.adminImports(query)))
      .handle("readImport", ({ params }) => importDetail(params.householdId, params.importId))
      .handle("retryImport", ({ params }) =>
        Effect.gen(function* () {
          const { storageBytes } = yield* library(params.householdId).overview();
          const result = yield* jobs.adminRetry(params.householdId, params.importId, storageBytes);
          if (result === "not-found") return yield* new NotFound();
          if (result === "no-room") return yield* new AdminRefused({ reason: "no-room" });
          if (result === "not-retryable") {
            return yield* new AdminRefused({ reason: "not-retryable" });
          }
          yield* record("retry_import", params.importId, `household ${params.householdId}`);
          return yield* importDetail(params.householdId, params.importId);
        }),
      )
      .handle("cancelImport", ({ params }) =>
        Effect.gen(function* () {
          const result = yield* jobs.adminCancel(params.householdId, params.importId);
          if (result === "not-found") return yield* new NotFound();
          if (result === "not-ready") return yield* new AdminRefused({ reason: "not-ready" });
          const staged = stagingKeys(params.householdId, params.importId);
          yield* bucket.delete(staged.all).pipe(Effect.orDie);
          yield* record("cancel_import", params.importId, `household ${params.householdId}`);
          return yield* importDetail(params.householdId, params.importId);
        }),
      )

      .handle("storage", () => storageReport)
      .handle("orphans", () => Effect.flatMap(householdIds, storage.orphans))
      .handle("removeOrphans", ({ payload }) =>
        Effect.gen(function* () {
          const result = yield* storage.removeOrphans(yield* householdIds, payload.keys);
          yield* record(
            "remove_orphans",
            "media storage",
            `${result.removed} files, ${result.bytes} bytes`,
          );
          return result;
        }),
      )

      .handle("importer", () => settings.status())
      .handle("clearCookies", ({ params }) =>
        changeSettings(
          (email) => settings.clearCookies(params.site, email),
          "clear_cookies",
          params.site,
        ),
      )
      .handle("clearProxy", () => changeSettings(settings.clearProxy, "clear_proxy", "proxy"))
      .handle("setTokenServer", ({ payload }) =>
        changeSettings(
          (email) => settings.setTokenServer(payload.enabled, email),
          "set_token_server",
          "youtube",
          payload.enabled ? "on" : "off",
        ),
      )

      .handle("sprites", () => sprites.report())
      .handle("activateSprites", ({ payload }) =>
        Effect.gen(function* () {
          const { packId, version } = payload;
          const slots = yield* sprites.activate(packId, version, payload.slots, yield* actor);
          if (!slots) return yield* new NotFound();
          yield* record("activate_sprite_pack", `${packId}@${version}`, slots.join(", "));
          return yield* sprites.report();
        }),
      )
      .handle("resetSpriteSlot", ({ params }) =>
        Effect.gen(function* () {
          if (!(yield* jobs.resetSpriteSlot(params.slot))) return yield* new NotFound();
          yield* record("reset_sprite_slot", params.slot);
          return yield* sprites.report();
        }),
      )
      .handle("destroySpritePack", ({ params }) =>
        Effect.gen(function* () {
          const result = yield* sprites.destroy(params.packId, params.version);
          if (result === "not-found") return yield* new NotFound();
          if (result === "in-use") return yield* new AdminRefused({ reason: "in-use" });
          yield* record("delete_sprite_pack", `${params.packId}@${params.version}`);
          return yield* sprites.report();
        }),
      )

      .handle("audit", ({ query }) =>
        auth.auditPage({
          actor: query.actor,
          action: query.action,
          q: query.q,
          before: Number(query.before) || undefined,
        }),
      ),
  );
};

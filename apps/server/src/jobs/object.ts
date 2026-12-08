import * as Workerd from "@alchemy.run/workerd";
import { SqliteClient } from "@effect/sql-sqlite-do";
import {
  type ContentLanguage,
  type ImportFailure,
  type MediaFailure,
  maxUploadBytes,
} from "@littleloop/shared";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Semaphore from "effect/Semaphore";
import { SqlClient } from "effect/sql";
import * as Admin from "../importing/admin.ts";
import * as Attempts from "../importing/attempts.ts";
import type { Link } from "../importing/link.ts";
import * as Imports from "../importing/repository.ts";
import * as Settings from "../importing/settings-store.ts";
import * as Sprites from "../sprites/repository.ts";
import * as Multipart from "./multipart.ts";
import * as Repository from "./repository.ts";
import * as Room from "./room.ts";

/**
 * One queue for the whole server: the processor asks one place for work, and the
 * imports that work belongs to are recorded beside it, as are the server's own
 * sprite packs.
 */
export class MediaJobs extends Workerd.DurableObject<MediaJobs>()(
  "MediaJobs",
  Effect.gen(function* () {
    const state = yield* Workerd.DurableObjectState;
    const migrations = yield* Workerd.SqlMigrations("./migrations/jobs");
    const limits: Room.RoomLimits = {
      quotaBytes: yield* Config.Number("HOUSEHOLD_QUOTA_BYTES").pipe(
        Config.withDefault(Room.defaultQuotaBytes),
      ),
      diskFloorBytes: yield* Config.Number("DISK_FLOOR_BYTES").pipe(
        Config.withDefault(Room.defaultDiskFloorBytes),
      ),
      importMaxBytes: yield* Config.Number("IMPORT_MAX_BYTES").pipe(
        Config.withDefault(maxUploadBytes),
      ),
    };

    return Effect.gen(function* () {
      yield* migrations.apply().pipe(Effect.orDie);
      const context = yield* Layer.build(SqliteClient.layer({ storage: state.raw.storage }));
      const run = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
        effect.pipe(Effect.provide(context), Effect.orDie);
      // What the processor last said about itself. Kept in memory only: it says
      // so again every few seconds.
      let processor: Settings.ProcessorStatus | null = null;
      let reconciledAt = 0;
      // Asking for room and taking it happen one request at a time.
      const gate = yield* Semaphore.make(1);
      const oneAtATime = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
        gate.withPermits(1)(run(effect));

      return {
        recordMultipart: (householdId: string, videoId: string, uploadId: string) =>
          run(Multipart.record(householdId, videoId, uploadId)),
        forgetMultipart: (uploadId: string) => run(Multipart.forget(uploadId)),
        multipartsOf: (householdId: string, videoId: string) =>
          run(Multipart.ofVideo(householdId, videoId)),
        multipartsBefore: (before: number) => run(Multipart.openedBefore(before)),
        /** `true` for one caller per interval: whose turn it is to clean up. */
        reconcileTurn: (everyMs: number) =>
          Effect.sync(() => {
            if (Date.now() - reconciledAt < everyMs) return false;
            reconciledAt = Date.now();
            return true;
          }),

        /** Books room for an upload: its job is the reservation. */
        admitUpload: (
          key: Repository.JobKey,
          bytes: number,
          usedBytes: number,
          abandonAfterMs: number,
        ) =>
          oneAtATime(
            Effect.gen(function* () {
              const refused = yield* Room.refusal(limits, key.householdId, {
                bytes,
                usedBytes,
                upload: true,
              });
              if (!refused) yield* Repository.addJob(key, bytes, abandonAfterMs);
              return refused;
            }),
          ),
        /** For smaller work that books nothing. */
        roomFor: (householdId: string, bytes: number, usedBytes: number) =>
          oneAtATime(Room.refusal(limits, householdId, { bytes, usedBytes })),
        room: (householdId: string) =>
          run(
            Effect.gen(function* () {
              return {
                ...(yield* Room.quotaOf(limits, householdId)),
                reservedBytes: yield* Room.reservedBytes(limits, householdId),
              };
            }),
          ),
        setQuota: (householdId: string, bytes: number | null, actor: string) =>
          run(Room.setQuota(householdId, bytes, actor)),
        add: (
          key: Repository.JobKey,
          sourceBytes: number,
          abandonAfterMs: number | null,
          generation: string | null = null,
        ) => run(Repository.addJob(key, sourceBytes, abandonAfterMs, generation)),
        forget: (key: Repository.JobKey) => run(Repository.forgetJob(key)),
        keepReceiving: (key: Repository.JobKey, abandonAfterMs: number) =>
          run(Repository.keepReceiving(key, abandonAfterMs)),
        queue: (key: Repository.JobKey) => run(Repository.queueJob(key)),
        /** The video is gone from the library: its work and its import go too. */
        forgetVideo: (householdId: string, videoId: string) =>
          run(
            Effect.gen(function* () {
              yield* Repository.forgetVideo(householdId, videoId);
              yield* Attempts.endAttempt(householdId, videoId, "stopped");
              yield* Imports.removeImport(householdId, videoId);
            }),
          ),
        takeAbandoned: () => run(Repository.takeAbandoned()),
        claim: (kind: Repository.JobKind) =>
          run(
            Effect.gen(function* () {
              const claimed = yield* Repository.claimJob(kind);
              if (!claimed) return null;
              const { householdId, videoId } = claimed.key;
              const record = yield* Imports.findImport(householdId, videoId);
              if (record && kind !== "thumbnail" && kind !== "sprites") {
                if (claimed.type === "job") yield* Attempts.startAttempt(claimed.key);
                else {
                  yield* Attempts.endAttempt(householdId, videoId, "failed", {
                    failure: "internal",
                  });
                }
              }
              if (claimed.type === "job" && record && kind === "download") {
                const sql = yield* SqlClient.SqlClient;
                yield* sql`
                  update import set state = 'downloading', progress = null,
                    updated_at = ${Date.now()}
                  where household_id = ${householdId} and id = ${videoId}`;
              }
              return { ...claimed, record };
            }),
          ),
        holdLease: (key: Repository.JobKey, token: string, progress: number | null) =>
          run(
            Effect.gen(function* () {
              const held = yield* Repository.holdLease(key, token);
              if (held && key.kind !== "thumbnail") {
                const sql = yield* SqlClient.SqlClient;
                yield* sql`
                  update import set progress = coalesce(${progress}, progress),
                    updated_at = ${Date.now()}
                  where household_id = ${key.householdId} and id = ${key.videoId}
                    and state in ('probing', 'downloading', 'processing')`;
              }
              return held;
            }),
          ),
        finish: (key: Repository.JobKey, token: string) => run(Repository.finishJob(key, token)),
        fail: (
          key: Repository.JobKey,
          token: string,
          failure: MediaFailure | ImportFailure,
          detail: string,
          retry: boolean,
        ) =>
          run(
            Effect.gen(function* () {
              const outcome = yield* Repository.failJob(key, token, failure, detail, retry);
              if (outcome !== null && key.kind !== "thumbnail") {
                yield* Attempts.endAttempt(key.householdId, key.videoId, "failed", {
                  failure,
                  detail,
                });
              }
              if (outcome === "failed" && key.kind !== "thumbnail") {
                yield* Imports.failImport(key.householdId, key.videoId, failure, detail);
              } else if (outcome === "queued" && key.kind === "download") {
                const sql = yield* SqlClient.SqlClient;
                yield* sql`
                  update import set state = 'queued', progress = null, updated_at = ${Date.now()}
                  where household_id = ${key.householdId} and id = ${key.videoId}
                    and state = 'downloading'`;
              }
              return outcome;
            }),
          ),
        state: (key: Repository.JobKey) => run(Repository.jobState(key)),

        imports: (householdId: string) => run(Imports.listImports(householdId)),
        findImport: (householdId: string, id: string) =>
          run(Imports.visibleImport(householdId, id)),
        createImport: (
          householdId: string,
          link: Link,
          language: ContentLanguage,
          usedBytes: number,
        ) =>
          oneAtATime(
            Effect.gen(function* () {
              // A link we will not follow takes no room, and says why.
              const refused = link.ok
                ? yield* Room.refusal(limits, householdId, { bytes: 1, usedBytes })
                : null;
              return refused ?? (yield* Imports.createImport(householdId, link, language));
            }),
          ),
        startImport: (householdId: string, id: string, usedBytes: number) =>
          oneAtATime(
            Effect.gen(function* () {
              const row = yield* Imports.visibleImport(householdId, id);
              const refused =
                row?.state === "ready"
                  ? yield* Room.refusal(limits, householdId, {
                      bytes: row.size_bytes ?? limits.importMaxBytes,
                      usedBytes,
                    })
                  : null;
              return refused ?? (yield* Imports.startImport(householdId, id));
            }),
          ),
        retryImport: (householdId: string, id: string, usedBytes: number) =>
          oneAtATime(
            Effect.gen(function* () {
              const row = yield* Imports.visibleImport(householdId, id);
              const refused =
                row && Imports.toImport(row).canRetry
                  ? yield* Room.refusal(limits, householdId, {
                      bytes: row.confirmed_at ? (row.size_bytes ?? limits.importMaxBytes) : 1,
                      usedBytes,
                    })
                  : null;
              return refused ?? (yield* Imports.retryImport(householdId, id));
            }),
          ),
        discardImport: (householdId: string, id: string) =>
          run(
            Effect.gen(function* () {
              const row = yield* Imports.removeImport(householdId, id);
              // A finished one only leaves the history: its video keeps its jobs.
              if (row && row.state !== "draft") {
                yield* Repository.forgetVideo(householdId, id);
                yield* Attempts.endAttempt(householdId, id, "stopped");
              }
              return row;
            }),
          ),
        failImport: (householdId: string, id: string, failure: ImportFailure | MediaFailure) =>
          run(Imports.failImport(householdId, id, failure, "")),
        probed: (
          key: Repository.JobKey,
          token: string,
          found: Imports.Found,
          hasPreview: boolean,
        ) =>
          run(
            Effect.gen(function* () {
              yield* Imports.probed(key, found, hasPreview);
              yield* Attempts.endAttempt(key.householdId, key.videoId, "ok", {
                provider: found.provider,
              });
              yield* Repository.finishJob(key, token);
            }),
          ),
        downloaded: (key: Repository.JobKey, token: string, found: Imports.Found, bytes: number) =>
          run(
            Effect.gen(function* () {
              yield* Repository.finishJob(key, token);
              yield* Attempts.endAttempt(key.householdId, key.videoId, "ok", {
                provider: found.provider,
              });
              yield* Imports.downloaded(key, found, bytes);
            }),
          ),
        imported: (key: Repository.JobKey, token: string) =>
          run(
            Effect.gen(function* () {
              yield* Repository.finishJob(key, token);
              yield* Attempts.endAttempt(key.householdId, key.videoId, "ok");
              return yield* Imports.imported(key.householdId, key.videoId);
            }),
          ),
        /** Whether a video or import still has work going, for orphan checks. */
        unfinished: (householdId: string, videoId: string) =>
          run(Repository.unfinished(householdId, videoId)),

        adminImports: (filter: Admin.ImportFilter) => run(Admin.adminImports(filter)),
        adminImport: (householdId: string, id: string) =>
          run(
            Effect.gen(function* () {
              const row = yield* Imports.findImport(householdId, id);
              if (!row) return null;
              return {
                entry: Admin.toAdminImport(row),
                attempts: yield* Attempts.listAttempts(householdId, id),
              };
            }),
          ),
        adminRetry: (householdId: string, id: string, usedBytes: number) =>
          oneAtATime(
            Effect.gen(function* () {
              const row = yield* Imports.findImport(householdId, id);
              const refused =
                row?.state === "failed"
                  ? yield* Room.refusal(limits, householdId, {
                      bytes: row.size_bytes ?? limits.importMaxBytes,
                      usedBytes,
                    })
                  : null;
              return refused ? ("no-room" as const) : yield* Admin.adminRetry(householdId, id);
            }),
          ),
        adminCancel: (householdId: string, id: string) => run(Admin.adminCancel(householdId, id)),
        importSources: (householdId: string) => run(Imports.importSourcesOf(householdId)),
        summary: () => run(Admin.importSummary()),

        spritePacks: () => run(Sprites.listPacks()),
        activeSprites: () => run(Sprites.listActive()),
        addSpritePack: (pack: Sprites.StoredPack) => run(Sprites.addPack(pack)),
        activateSprites: (
          slots: ReadonlyArray<string>,
          packId: string,
          version: number,
          actor: string,
        ) => run(Sprites.activate(slots, packId, version, actor)),
        resetSpriteSlot: (slot: string) => run(Sprites.resetSlot(slot)),
        removeSpritePack: (id: string, version: number) => run(Sprites.removePack(id, version)),
        startSpriteUpload: (id: string, actor: string) => run(Sprites.startUpload(id, actor)),
        spriteUpload: (id: string) => run(Sprites.findUpload(id)),
        decideSpriteUpload: (id: string, outcome: Sprites.UploadOutcome) =>
          run(Sprites.decideUpload(id, outcome)),
        endSpriteUpload: (id: string) => run(Sprites.endUpload(id)),
        sweepSpriteUploads: (before: number) => run(Sprites.forgetUploads(before)),

        settings: () => run(Settings.readSettings()),
        saveSetting: (name: Settings.SettingName, value: string | null, actor: string) =>
          run(Settings.saveSetting(name, value, actor)),
        reportProcessor: (status: Omit<Settings.ProcessorStatus, "at">) =>
          run(
            Effect.gen(function* () {
              processor = { ...status, at: Date.now() };
              if (status.disk) yield* Room.saveDisk(status.disk);
            }),
          ),
        processorStatus: () => Effect.sync(() => processor),
        sweepImports: () => run(Imports.sweepImports()),
      };
    });
    // A setting that is not a number stops the deploy.
  }).pipe(Effect.orDie),
) {}

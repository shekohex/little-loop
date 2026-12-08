import * as Workerd from "@alchemy.run/workerd";
import { SqliteClient } from "@effect/sql-sqlite-do";
import type { ContentLanguage, ImportFailure, MediaFailure } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { SqlClient } from "effect/sql";
import type { Link } from "../importing/link.ts";
import * as Imports from "../importing/repository.ts";
import * as Repository from "./repository.ts";

/**
 * One queue for the whole server: the processor asks one place for work, and the
 * imports that work belongs to are recorded beside it.
 */
export class MediaJobs extends Workerd.DurableObject<MediaJobs>()(
  "MediaJobs",
  Effect.gen(function* () {
    const state = yield* Workerd.DurableObjectState;
    const migrations = yield* Workerd.SqlMigrations("./migrations/jobs");

    return Effect.gen(function* () {
      yield* migrations.apply().pipe(Effect.orDie);
      const context = yield* Layer.build(SqliteClient.layer({ storage: state.raw.storage }));
      const run = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
        effect.pipe(Effect.provide(context), Effect.orDie);

      return {
        add: (key: Repository.JobKey, sourceBytes: number, abandonAfterMs: number | null) =>
          run(Repository.addJob(key, sourceBytes, abandonAfterMs)),
        keepReceiving: (key: Repository.JobKey, abandonAfterMs: number) =>
          run(Repository.keepReceiving(key, abandonAfterMs)),
        queue: (key: Repository.JobKey) => run(Repository.queueJob(key)),
        /** The video is gone from the library: its work and its import go too. */
        forgetVideo: (householdId: string, videoId: string) =>
          run(
            Effect.andThen(
              Repository.forgetVideo(householdId, videoId),
              Imports.removeImport(householdId, videoId),
            ),
          ),
        takeAbandoned: () => run(Repository.takeAbandoned()),
        claim: (kind: Repository.JobKind) =>
          run(
            Effect.gen(function* () {
              const claimed = yield* Repository.claimJob(kind);
              if (!claimed) return null;
              const { householdId, videoId } = claimed.key;
              const record = yield* Imports.findImport(householdId, videoId);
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
        createImport: (householdId: string, link: Link, language: ContentLanguage) =>
          run(Imports.createImport(householdId, link, language)),
        startImport: (householdId: string, id: string) => run(Imports.startImport(householdId, id)),
        retryImport: (householdId: string, id: string) => run(Imports.retryImport(householdId, id)),
        discardImport: (householdId: string, id: string) =>
          run(
            Effect.gen(function* () {
              const row = yield* Imports.removeImport(householdId, id);
              // A finished one only leaves the history: its video keeps its jobs.
              if (row && row.state !== "draft") yield* Repository.forgetVideo(householdId, id);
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
            Effect.andThen(
              Imports.probed(key, found, hasPreview),
              Repository.finishJob(key, token),
            ),
          ),
        downloaded: (key: Repository.JobKey, token: string, found: Imports.Found, bytes: number) =>
          run(
            Effect.andThen(Repository.finishJob(key, token), Imports.downloaded(key, found, bytes)),
          ),
        imported: (key: Repository.JobKey, token: string) =>
          run(
            Effect.andThen(
              Repository.finishJob(key, token),
              Imports.imported(key.householdId, key.videoId),
            ),
          ),
        sweepImports: () => run(Imports.sweepImports()),
      };
    });
  }),
) {}

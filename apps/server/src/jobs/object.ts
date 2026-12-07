import * as Workerd from "@alchemy.run/workerd";
import { SqliteClient } from "@effect/sql-sqlite-do";
import type { MediaFailure } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { SqlClient } from "effect/sql";
import * as Repository from "./repository.ts";

/** One queue for the whole server: the processor asks one place for work. */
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
        forgetVideo: (householdId: string, videoId: string) =>
          run(Repository.forgetVideo(householdId, videoId)),
        takeAbandoned: () => run(Repository.takeAbandoned()),
        claim: (kind: Repository.JobKind) => run(Repository.claimJob(kind)),
        holdLease: (key: Repository.JobKey, lease: string) => run(Repository.holdLease(key, lease)),
        finish: (key: Repository.JobKey, lease: string) => run(Repository.finishJob(key, lease)),
        fail: (
          key: Repository.JobKey,
          lease: string,
          failure: MediaFailure,
          detail: string,
          retry: boolean,
        ) => run(Repository.failJob(key, lease, failure, detail, retry)),
        state: (key: Repository.JobKey) => run(Repository.jobState(key)),
      };
    });
  }),
) {}

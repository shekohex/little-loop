import * as Workerd from "@alchemy.run/workerd";
import { SqliteClient } from "@effect/sql-sqlite-do";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { SqlClient } from "effect/sql";
import * as Repository from "./repository.ts";

/** One household's library metadata. Addressed by household id. */
export class HouseholdLibrary extends Workerd.DurableObject<HouseholdLibrary>()(
  "HouseholdLibrary",
  Effect.gen(function* () {
    const state = yield* Workerd.DurableObjectState;
    const migrations = yield* Workerd.SqlMigrations("./migrations/library");

    return Effect.gen(function* () {
      yield* migrations.apply().pipe(Effect.orDie);
      const context = yield* Layer.build(SqliteClient.layer({ storage: state.raw.storage }));
      const run = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
        effect.pipe(Effect.provide(context), Effect.orDie);

      const summary = (householdId: string) =>
        run(Repository.summary(householdId, migrations.records.length));

      return {
        summary,
        rename: (householdId: string, name: string) =>
          run(Repository.rename(householdId, name)).pipe(Effect.andThen(summary(householdId))),
        findMedia: (id: string) => run(Repository.findMedia(id)),
        putMedia: (media: Repository.MediaRecord) => run(Repository.putMedia(media)),
      };
    });
  }),
) {}

/**
 * The importer settings made in the dashboard, beside the queue that uses them.
 * Secret values arrive here already encrypted (`vault.ts`).
 */
import type { Disk } from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";

export type SettingName =
  | "cookies:youtube"
  | "cookies:instagram"
  | "cookies:facebook"
  | "proxy"
  /** `off` stops using a deployed token server. */
  | "youtube-tokens";

export interface Setting {
  readonly value: string;
  readonly updatedAt: number;
  readonly updatedBy: string;
}

export type Settings = Partial<Record<SettingName, Setting>>;

/** What the media processor says about itself. */
export interface ProcessorStatus {
  readonly disk: Disk | null;
  readonly decoder: boolean;
  /** A token server was deployed beside it. */
  readonly tokenServer: boolean;
  /** Sites it was given cookies for as a Docker secret. */
  readonly deployCookies: ReadonlyArray<string>;
  readonly deployProxy: boolean;
  readonly at: number;
}

export const readSettings = Effect.fn("settings.read")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{
    name: SettingName;
    value: string;
    updated_at: number;
    updated_by: string;
  }>`select * from importer_setting`;
  return Object.fromEntries(
    rows.map((row) => [
      row.name,
      { value: row.value, updatedAt: row.updated_at, updatedBy: row.updated_by },
    ]),
  ) as Settings;
});

/** `null` removes it. */
export const saveSetting = Effect.fn("settings.save")(function* (
  name: SettingName,
  value: string | null,
  actor: string,
) {
  const sql = yield* SqlClient.SqlClient;
  if (value === null) {
    yield* sql`delete from importer_setting where name = ${name}`;
    return;
  }
  yield* sql`
    insert into importer_setting (name, value, updated_at, updated_by)
    values (${name}, ${value}, ${Date.now()}, ${actor})
    on conflict (name) do update set value = excluded.value, updated_at = excluded.updated_at,
      updated_by = excluded.updated_by`;
});

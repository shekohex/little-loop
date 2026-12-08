-- One row for every time the processor took up an import, for the
-- administrator's retry history.
create table import_attempt (
  id integer primary key autoincrement,
  household_id text not null,
  import_id text not null,
  kind text not null,
  started_at integer not null,
  ended_at integer,
  -- `running` until the processor answers or the work is taken away.
  outcome text not null default 'running',
  failure text,
  provider text,
  detail text
);
create index import_attempt_by_import on import_attempt (household_id, import_id, id);

-- The importer's settings from the dashboard. Secret values are stored
-- encrypted; this object never sees them in the clear.
create table importer_setting (
  name text not null primary key,
  value text not null,
  updated_at integer not null,
  updated_by text not null
);

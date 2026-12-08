-- A household's own storage quota, where the server's usual one will not do.
create table household_quota (
  household_id text not null primary key,
  bytes integer not null,
  updated_at integer not null,
  updated_by text not null
);
-- How much space the media processor last saw. Kept, so that a restart does not
-- leave the server guessing.
create table server_disk (
  id integer not null primary key check (id = 1),
  free_bytes integer not null,
  total_bytes integer not null,
  at integer not null
);

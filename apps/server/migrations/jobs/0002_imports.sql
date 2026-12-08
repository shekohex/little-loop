-- Links parents asked for. One row per import, kept as history: `removed_at`
-- takes it out of the parents' sight without losing what happened. Its id is
-- also the id of the video it becomes, and of its jobs.
create table import (
  household_id text not null,
  id text not null,
  -- The site, or null when the link is not on a supported one.
  source text,
  -- The site's own name for the video, or the path of a share link.
  ref text,
  -- Without tracking parameters or anything else that could be a secret.
  url text not null,
  canonical_url text,
  -- Which way of asking the site answered.
  provider text,
  content_language text not null,
  state text not null,
  failure text,
  -- For the administrator, with addresses redacted.
  detail text,
  title text,
  duration_ms integer,
  size_bytes integer,
  has_preview integer not null default 0,
  progress real,
  retries integer not null default 0,
  -- When the parent said "Import video", and when it reached the library.
  confirmed_at integer,
  imported_at integer,
  removed_at integer,
  created_at integer not null,
  updated_at integer not null,
  primary key (household_id, id)
);
create index import_by_household on import (household_id, created_at);

-- A job that failed for a passing reason waits a little before the next try.
alter table job add column not_before integer not null default 0;
-- When the current lease was taken, for limits on how long one may run.
alter table job add column claimed_at integer;

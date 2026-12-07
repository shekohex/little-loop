-- Work for the media processor, one row per video and kind. `receiving`: the parent is still
-- sending parts. `queued` and `running`: the media processor's work. Finished
-- jobs stay as a record.
create table job (
  household_id text not null,
  video_id text not null,
  kind text not null,
  state text not null,
  source_bytes integer not null,
  attempts integer not null,
  lease text,
  -- `receiving`: when it counts as abandoned. `running`: when the lease ends.
  deadline integer,
  failure text,
  detail text,
  created_at integer not null,
  updated_at integer not null,
  primary key (household_id, video_id, kind)
);
create index job_by_state on job (state, created_at);

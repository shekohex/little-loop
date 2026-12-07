create table household (
  id text not null primary key,
  name text not null,
  created_at integer not null
);
-- Metadata only: media bytes live in the Media bucket, never in a Durable Object.
create table media (
  id text not null primary key,
  storage_key text not null unique,
  content_type text not null,
  created_at integer not null
);

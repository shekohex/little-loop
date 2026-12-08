-- The UI language an adult chose. Null until they choose one.
alter table allowed_email add column ui_locale text;

-- Devices that may watch a household's published videos. Only a hash of each
-- credential is kept.
create table device (
  id text not null primary key,
  household_id text not null,
  name text not null,
  platform text not null,
  kind text not null check (kind in ('paired', 'own')),
  token_hash text not null unique,
  -- For a parent's own device: the sign-in it lives and dies with.
  session_id text,
  created_at integer not null,
  last_seen_at integer not null
);
create index device_by_household on device (household_id);

-- Waiting pairing codes, hashed. Used once, then gone.
create table pairing_code (
  code_hash text not null primary key,
  household_id text not null,
  created_by text not null,
  expires_at integer not null
);

-- Failed tries at a code, for the rate limit.
create table pairing_attempt (
  source text not null,
  at integer not null
);

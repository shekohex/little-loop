-- Sprite packs belong to the whole server. A version is never changed: its
-- atlases are named by their contents, in the bucket under `sprites/`.
create table sprite_pack (
  id text not null,
  version integer not null,
  -- Name, author, animations and the slots they are for, as JSON.
  manifest text not null,
  bytes integer not null,
  uploaded_by text not null,
  uploaded_at integer not null,
  primary key (id, version)
);
-- The slots a pack is turned on for. A slot without a row shows the app's art.
create table sprite_slot (
  slot text not null primary key,
  pack_id text not null,
  version integer not null,
  updated_by text not null,
  updated_at integer not null
);
-- A zip being checked, until whoever sent it has been answered.
create table sprite_upload (
  id text not null primary key,
  actor text not null,
  -- What became of it, as JSON. Null while the processor has it.
  outcome text,
  created_at integer not null
);

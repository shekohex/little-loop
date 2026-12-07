-- Set once the optional child profile step was answered, saved or skipped.
alter table household add column child_setup_at integer;

create table child_profile (
  id text not null primary key,
  display_name text,
  avatar text not null,
  updated_at integer not null
);

create table album (
  id text not null primary key,
  artwork text not null,
  label_ar text,
  label_en text,
  position integer not null,
  created_at integer not null
);

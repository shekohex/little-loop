-- Several children per household. The row the one-child server called `child` stays,
-- and is the first child: it keeps its id, so a device that remembered it still does.
alter table child_profile add column created_at integer not null default 0;
update child_profile set created_at = updated_at where created_at = 0;

-- An album is for every child unless `restricted`, and then only for the children in
-- album_child (possibly none, after the only child it was for was removed).
alter table album add column restricted integer not null default 0;
create table album_child (
  album_id text not null,
  child_id text not null,
  primary key (album_id, child_id)
);
create index album_child_by_child on album_child (child_id);

-- Which parents' apps said the household is unlocked (the store build's purchase).
-- A yes only: no purchase token, order id or billing identifier is ever stored. The
-- household is unlocked while any parent's mark is here; a parent clears only their own.
create table household_unlock (
  user_id text not null primary key,
  marked_at integer not null
);

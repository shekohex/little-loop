-- Which file holds the chosen picture (null: the one name used before this), and
-- when it was chosen, so that an older choice finishing late changes nothing.
alter table video add column custom_thumbnail_gen text;
alter table video add column custom_thumbnail_at integer not null default 0;

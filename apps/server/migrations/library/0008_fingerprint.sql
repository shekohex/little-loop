-- A cheap content fingerprint, so a parent can be told a file is already here.
-- Null for videos from before it, and for ones imported from a link.
alter table video add column fingerprint text;
create index video_by_fingerprint on video (fingerprint);

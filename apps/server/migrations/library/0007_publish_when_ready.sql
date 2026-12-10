-- A parent may ask for a video to be published as soon as it is ready, so a batch
-- does not wait for the app that sent it.
alter table video add column publish_when_ready integer not null default 0;

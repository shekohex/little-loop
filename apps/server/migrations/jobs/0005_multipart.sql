-- Every multipart upload open in the object store. The store cannot be asked
-- for them from here, so a row stays until the upload is joined or aborted.
create table multipart (
  upload_id text not null primary key,
  household_id text not null,
  video_id text not null,
  created_at integer not null
);

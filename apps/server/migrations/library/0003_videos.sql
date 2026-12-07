-- Metadata only: media bytes live in the Media bucket, under keys built from
-- the household and video ids.
create table video (
  id text not null primary key,
  file_name text not null,
  title text not null,
  description text,
  title_ar text,
  title_en text,
  description_ar text,
  description_en text,
  content_language text not null,
  status text not null,
  failure text,
  source_bytes integer not null,
  stored_bytes integer not null,
  -- Changes whenever the shown picture does, so no device keeps an old one.
  thumbnail_version integer not null default 1,
  -- 0 while the picture is the one taken from the video.
  custom_thumbnail_bytes integer not null default 0,
  duration_ms integer,
  width integer,
  height integer,
  video_codec text,
  audio_codec text,
  -- The bucket's multipart upload, while parts are arriving.
  upload_id text,
  created_at integer not null,
  updated_at integer not null,
  published_at integer
);

create table upload_part (
  video_id text not null,
  part_number integer not null,
  etag text not null,
  size integer not null,
  primary key (video_id, part_number)
);

create table album_video (
  album_id text not null,
  video_id text not null,
  position integer not null,
  primary key (album_id, video_id)
);
create index album_video_by_video on album_video (video_id);

-- Only ever held the placeholder clip.
drop table media;

-- The first learning collections. Every household gets them once: a new one as
-- its library is created, an existing one the next time its library opens.
insert into album (id, artwork, label_ar, label_en, position, created_at) values
  ('animals', 'animals', 'الحيوانات', 'Animals', 1, unixepoch() * 1000),
  ('numbers', 'numbers', 'الأرقام', 'Numbers', 2, unixepoch() * 1000),
  ('songs', 'songs', 'أغاني تعليمية', 'Learning Songs', 3, unixepoch() * 1000)
on conflict (id) do nothing;

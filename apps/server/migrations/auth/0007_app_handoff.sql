-- One-time codes that hand a sign-in made in the browser to the Android app.
-- Only a hash of each code is kept, bound to a challenge only that app can meet.
create table app_handoff (
  code_hash text not null primary key,
  user_id text not null,
  challenge text not null,
  expires_at integer not null
);

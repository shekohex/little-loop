-- Nonces the Android app puts into a Google ID token. Each signs in once, so a
-- token cannot be used again. Only a hash of each is kept.
create table google_nonce (
  nonce_hash text not null primary key,
  expires_at integer not null
);

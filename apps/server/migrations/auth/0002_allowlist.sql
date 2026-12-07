create table allowed_email (
  email text not null primary key,
  is_server_admin integer not null default 0,
  household_id text,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at integer not null
);

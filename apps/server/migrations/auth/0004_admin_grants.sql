-- Where a server admin grant came from. `is_server_admin` stays the effective
-- role: it holds while either source does.
alter table allowed_email add column admin_from_env integer not null default 0;
alter table allowed_email add column admin_from_dashboard integer not null default 0;

-- Until now the only way to be an admin was the operator's environment.
update allowed_email set admin_from_env = 1 where is_server_admin = 1;

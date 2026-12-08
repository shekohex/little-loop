-- The administrator's label for a household; parents are never asked for one.
alter table household add column name text;

-- When this adult last used the app, written at most every few minutes.
alter table allowed_email add column last_seen_at integer;

-- The audit log only ever grows.
create trigger admin_audit_no_update before update on admin_audit
begin
  select raise(abort, 'admin_audit is append-only');
end;
create trigger admin_audit_no_delete before delete on admin_audit
begin
  select raise(abort, 'admin_audit is append-only');
end;
create index admin_audit_by_action on admin_audit (action, id);

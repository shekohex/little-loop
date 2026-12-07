-- Households that exist. Membership is `allowed_email.household_id`, keyed by
-- email so the administrator can assign a parent before their first sign-in.
create table household (
  id text not null primary key,
  created_at integer not null
);

-- M0 put the seeded operator in a placeholder household nobody had set up.
-- Every adult now gets a household through onboarding or assignment.
update allowed_email set household_id = null where household_id = 'home';

create table admin_audit (
  id integer primary key autoincrement,
  actor_email text not null,
  action text not null,
  target text not null,
  detail text,
  at integer not null
);

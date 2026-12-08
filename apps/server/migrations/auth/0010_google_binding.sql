-- An approval belongs to one Google account (issuer and subject), not only to
-- an email address.
alter table allowed_email add column google_iss text;
alter table allowed_email add column google_sub text;

-- Before this, a second Google account with the same email was linked to the
-- same adult. The first one is the one that was approved: sign the adult out
-- everywhere and forget the others.
delete from "session" where userId in (
  select userId from account where providerId = 'google' group by userId having count(*) > 1
);
delete from account where providerId = 'google' and id not in (
  select id from (
    select id, row_number() over (partition by userId order by createdAt, id) as nth
    from account where providerId = 'google'
  ) where nth = 1
);

-- Everyone who has signed in is bound to the account they signed in with, so
-- their sessions carry on. Anyone still invited is bound at first sign-in.
update allowed_email set google_sub = (
  select a.accountId from account a join "user" u on u.id = a.userId
  where a.providerId = 'google' and lower(u.email) = allowed_email.email
  limit 1
);
update allowed_email set google_iss = 'https://accounts.google.com' where google_sub is not null;

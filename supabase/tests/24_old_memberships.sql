-- Balance and hold as editable details, and old memberships becoming real ones.
insert into public.catalog_items (item_type, status, slug, title, price_cents)
values ('membership', 'published', 'the-maker-membership', 'The Maker', 5500) on conflict (slug) do nothing;
select * from public.import_old_families($json$[
  {"household": 1, "email": "p1@example.test", "name": "Pat One", "credit_hold": true},
  {"household": 2, "email": "p2@example.test", "name": "Pat Two"},
  {"household": 3, "email": "p3@example.test", "name": "Pat Three"}
]$json$) \gset
create temp table details as select $json$[
  {"household": 1, "balance": -500, "member_level": "The Maker (Individual)", "member_expires": "2099-05-01"},
  {"household": 2, "member_level": "The Maker (Individual)", "member_expires": "2020-05-01"},
  {"household": 3, "member_level": "Unknown plan", "member_expires": "2099-05-01"}
]$json$::jsonb as items;
select * from public.import_old_customer_details((select items from details)) \gset
select id as p1 from auth.users where email = 'p1@example.test' \gset
select tests.eq((select balance_cents from public.customer_details where id = :'p1'), -500::bigint, 'the old balance becomes a customer detail');
select tests.eq((select credit_hold from public.customer_details where id = :'p1'), true, 'the old credit hold becomes a customer detail');
update public.customer_details set balance_cents = null, credit_hold = false where id = :'p1';
select * from public.import_old_customer_details((select items from details)) \gset
select tests.eq((select balance_cents from public.customer_details where id = :'p1'), null::bigint, 'a second run does not bring back a cleared balance');

select * from public.convert_old_memberships() \gset one_
select tests.eq(:one_converted, 1, 'only unexpired memberships with a matching plan are converted');
select tests.eq(:one_plan_not_found, 1, 'memberships without a matching plan are reported');
select tests.eq((select (expires_at at time zone 'America/New_York')::date from public.memberships where account_id = :'p1'), '2099-05-01'::date, 'the end date is kept');
select tests.eq((select starts_at <= now() from public.memberships where account_id = :'p1'), true, 'it has already started');
select * from public.convert_old_memberships() \gset two_
select tests.eq(:two_converted, 0, 'a second run adds nothing');
select tests.eq(:two_already_members, 1, 'a second run sees the member');
select tests.login(:'p1');
set role authenticated;
select tests.eq((select count(*)::int from public.memberships), 1, 'the family sees their membership');
select tests.throws($$select convert_old_memberships()$$, 'permission denied', 'families cannot run the conversion');
reset role;
select * from public.undo_old_family_import() \gset undo_
select tests.eq(:undo_accounts_removed, 3, 'undo removes accounts whose only membership was converted');
select tests.eq((select count(*)::int from public.memberships where order_id is null), 0, 'undo removes converted memberships');

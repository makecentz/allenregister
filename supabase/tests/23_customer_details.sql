-- Customer details: filled from the old system, editable by permitted staff,
-- invisible to families, and counted in the dashboard totals.
select * from public.import_old_families($json$[
  {"household": 1, "email": "p1@example.test", "name": "Pat One", "phone": "(215) 555-0100", "zip": "19119",
   "children": [{"id": 11, "first": "Kit", "last": "One", "born": "2018-04-05"}],
   "history": [{"id": 501, "child": 11, "person": "Kit One", "kind": "camp", "title": "Week 1"}]},
  {"household": 2, "email": "p2@example.test", "name": "Pat Two"}
]$json$) \gset
create temp table details as select $json$[
  {"household": 1, "gender": "Female", "born": "1985-02-03", "other_phone": "(267) 555-0111", "tuition": 45000, "donation_count": 2, "donations": 7500,
   "last_donation_on": "2026-01-02", "last_donation": 2500, "member_level": "The Maker", "member_expires": "2099-01-01",
   "children": [{"id": 11, "gender": "Male"}], "notes": [{"key": "n1", "on": "2025-01-02 10:00:00Z", "body": "[Old system] Called"}]},
  {"household": 999, "gender": "Male"}
]$json$::jsonb as items;
select * from public.import_old_customer_details((select items from details)) \gset one_
select tests.eq(:one_updated_accounts, 1, 'matching accounts are filled');
select tests.eq(:one_not_found, 1, 'households that were never imported are reported');
select tests.eq(:one_notes_added, 1, 'old staff notes come along');
select tests.eq((select phone from public.customer_details d join auth.users u using (id) where email = 'p1@example.test'), '(215) 555-0100', 'the first import''s phone is copied over');
select tests.eq((select gender from public.participants where first_name = 'Kit'), 'Male', 'the child''s gender is filled');
select tests.eq((select count(*)::int from public.audit_log where table_name = 'customer_details'), 0, 'the bulk import is not logged row by row');

select id as p1 from auth.users where email = 'p1@example.test' \gset
select id as p2 from auth.users where email = 'p2@example.test' \gset
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq((select account_id from find_customer_accounts('267-555-0111')), :'p1'::uuid, 'search finds the second phone number');
insert into public.customer_details (id, gender) values (:'p1', 'Non-binary')
on conflict (id) do update set gender = excluded.gender;
select tests.eq((select updated_by from public.customer_details where id = :'p1'), '00000000-0000-0000-0000-0000000000cf'::uuid, 'staff edits record who made them');
select tests.eq((customer_totals()->>'accounts')::int, 4, 'totals count every customer and no staff');
select tests.eq((customer_totals()->>'children')::int, 1, 'totals count children');
select tests.eq((customer_totals()->>'members')::int, 1, 'totals count unexpired old memberships');
select tests.eq((customer_totals()->>'past_tuition_cents')::int, 45000, 'staff with Reports see money');
reset role;
select tests.eq((select count(*)::int from public.audit_log where table_name = 'customer_details'), 1, 'staff edits are logged');

select * from public.import_old_customer_details((select items from details)) \gset two_
select tests.eq(:two_notes_added, 0, 'a second run adds no duplicate notes');
select tests.eq((select gender from public.customer_details where id = :'p1'), 'Non-binary', 'a second run keeps staff edits');

delete from public.staff_permissions where user_id = '00000000-0000-0000-0000-0000000000cf' and permission = 'reports';
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq(customer_totals()->>'past_tuition_cents', null::text, 'staff without Reports do not see money');
reset role;
select tests.login(:'p1');
set role authenticated;
select tests.eq((select count(*)::int from public.customer_details), 0, 'families cannot see staff-held details');
select tests.throws($$select customer_totals()$$, 'permission', 'families cannot see totals');
select tests.throws($$insert into customer_details (id) values (auth.uid())$$, 'row-level security', 'families cannot write details');
select tests.throws($$select import_old_customer_details('[]')$$, 'permission denied', 'the details import cannot be run through the API');
reset role;

select * from public.undo_old_family_import() \gset undo_
select tests.eq(:undo_accounts_removed, 1, 'undo still removes untouched accounts');
select tests.eq((select count(*)::int from auth.users where id = :'p1'), 1, 'undo keeps an account staff have edited');

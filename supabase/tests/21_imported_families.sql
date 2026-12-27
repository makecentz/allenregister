-- Importing families from the old system: accounts, children and history come
-- in once, nobody is subscribed to email, only permitted staff can look, and
-- undo keeps any account that has been used since.
insert into public.participants (account_id, first_name, last_name)
values ('00000000-0000-0000-0000-00000000000a', 'Sam', 'Existing');

create temp table batch as select $json$[
  {"household": 1, "email": "New.Parent@example.test", "name": "New Parent", "phone": "2155550100", "zip": "19119",
   "children": [{"id": 11, "first": "Kit", "last": "Parent", "born": "2018-04-05"}, {"id": 12, "first": "Lee", "last": "Parent", "born": null}],
   "history": [{"id": 501, "child": 11, "person": "Kit Parent", "kind": "camp", "title": "Week 1", "session": "Summer Camp 2026", "starts": "2026-06-15", "ends": "2026-06-19"},
               {"id": 502, "child": null, "person": "New Parent", "kind": "class", "title": "Clay", "session": "Fall 2025", "starts": "2025-09-08", "ends": null}]},
  {"household": 2, "email": "a@example.test", "name": "Old Name",
   "children": [{"id": 21, "first": "sam", "last": "existing", "born": "2017-01-01"}, {"id": 22, "first": "Ash", "last": "Existing", "born": "2016-01-01"}]},
  {"household": 3, "email": "used@example.test", "name": "Used Parent",
   "children": [{"id": 31, "first": "Bo", "last": "Used", "born": "2019-01-01"}]}
]$json$::jsonb as families;
grant select on batch to authenticated;

select * from public.import_old_families((select families from batch)) \gset first_
select tests.eq(:first_new_accounts, 2, 'new accounts are created');
select tests.eq(:first_matched_accounts, 1, 'an existing account with the same email is reused');
select tests.eq(:first_children_added, 4, 'children already on the account are not duplicated');
select tests.eq(:first_history_added, 2, 'old classes and camp weeks come along');
select * from public.import_old_families((select families from batch)) \gset again_
select tests.eq(:again_already_imported, 3, 'running the file twice skips everyone');
select tests.eq(:again_children_added, 0, 'running the file twice adds no children');

select tests.eq((select count(*)::int from public.imported_program_history h join public.participants p on p.id = h.participant_id
  where p.first_name = 'Kit'), 1, 'camp history is linked to the child');
select tests.eq((select count(*)::int from public.registrations r join auth.users u on u.id = r.account_id
  where u.email = 'new.parent@example.test'), 0, 'history does not become registrations');
select tests.eq((select status from public.mailer_contacts where email = 'new.parent@example.test'), 'unsubscribed',
  'imported families are not subscribed to marketing');

select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
select public.mailer_sync_account_contacts();
select tests.eq((select count(*)::int from public.imported_accounts), 3, 'permitted staff see imported accounts');
select tests.eq((select email from find_customer_accounts('(215) 555-0100')), 'new.parent@example.test', 'staff find an imported account by its old phone number');
select tests.eq((select count(*)::int from list_customer_accounts(true)), 3, 'accounts with children are listed');
select tests.eq((select total::int from list_customer_accounts(false, 1, 0)), 4, 'the list reports the full count and leaves staff out');
select tests.throws($$select * from import_old_families('[]')$$, 'permission denied', 'the import cannot be run through the API');
select tests.throws($$select * from undo_old_family_import()$$, 'permission denied', 'the undo cannot be run through the API');
reset role;
select tests.eq((select status from public.mailer_contacts where email = 'new.parent@example.test'), 'unsubscribed',
  'the Mailer sync leaves them opted out');

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq((select count(*)::int from public.imported_accounts), 0, 'families cannot see old-system records');
select tests.eq((select count(*)::int from public.imported_program_history), 0, 'families cannot see old-system history');
select tests.throws($$select * from list_customer_accounts()$$, 'permission', 'families cannot list accounts');
reset role;
delete from public.staff_permissions where user_id = '00000000-0000-0000-0000-0000000000cf' and permission = 'customers';
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq((select count(*)::int from public.imported_accounts), 0, 'admins without the Customers permission cannot see them');
reset role;

insert into public.participants (account_id, first_name, last_name)
select id, 'Added', 'Later' from auth.users where email = 'used@example.test';
select * from public.undo_old_family_import() \gset undo_
select tests.eq(:undo_accounts_removed, 1, 'undo removes untouched imported accounts');
select tests.eq(:undo_accounts_kept, 2, 'undo keeps accounts that existed before or were used since');
select tests.eq((select count(*)::int from auth.users where email = 'new.parent@example.test'), 0, 'the untouched account is gone');

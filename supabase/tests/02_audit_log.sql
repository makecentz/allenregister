-- The audit log records who changed what, hides private answers, and cannot
-- be edited or faked.
insert into catalog_items (id, item_type, status, slug, title, price_cents) values
  ('10000000-0000-0000-0000-000000000001', 'class', 'draft', 'pottery', 'Pottery', 30000);
insert into participants (id, account_id, first_name, last_name) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Kid', 'A');
truncate audit_log;

-- A staff member edits a class in the portal.
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
update catalog_items set price_cents = 32000, status = 'published' where slug = 'pottery';
select tests.eq((select count(*) from audit_log), 0::bigint, 'staff who are not administrators cannot read the log');
select tests.throws($$delete from audit_log$$, 'permission denied', 'nobody can delete log entries');
select tests.throws($$insert into audit_log (actor_kind, action, table_name) values ('staff', 'update', 'x')$$,
  'permission denied', 'nobody can write log entries directly');
reset role;

select tests.eq(
  (select row(actor_id, actor_kind, action, table_name)::text from audit_log order by id desc limit 1),
  row('00000000-0000-0000-0000-0000000000cf'::uuid, 'staff', 'update', 'catalog_items')::text,
  'a staff edit is logged under that staff member');
select tests.eq(
  (select changes->'price_cents' from audit_log order by id desc limit 1),
  '[30000, 32000]'::jsonb, 'the log keeps the before and after values');

-- A family's own changes are not logged.
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
update participants set first_name = 'Kiddo';
insert into scholarships (account_id, household_size, income_range, requested_percent, reason)
values ('00000000-0000-0000-0000-00000000000a', 4, 'under_35k', 50, 'Private reason text here please.');
reset role;
select tests.eq((select count(*) from audit_log where table_name in ('participants', 'scholarships')), 0::bigint,
  'changes a family makes to its own records are not logged');

-- An administrator approves the scholarship: logged, without private answers.
select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
update scholarships set status = 'approved', award_percent = 50, award_budget_cents = 10000, valid_until = current_date + 30;
select tests.eq((select count(*) from audit_log where table_name = 'scholarships'), 1::bigint, 'administrators can read the log');
select tests.eq(
  (select (changes ? 'reason') or (changes ? 'income_range') or (changes ? 'household_size') from audit_log where table_name = 'scholarships'),
  false, 'private scholarship answers never reach the log');
reset role;

-- Server code acting for a staff member, and Stripe webhooks.
select tests.service_role('00000000-0000-0000-0000-0000000000ad');
delete from staff_roles where user_id = '00000000-0000-0000-0000-0000000000cf';
select tests.eq((select row(actor_id, actor_kind)::text from audit_log where table_name = 'staff_roles'),
  row('00000000-0000-0000-0000-0000000000ad'::uuid, 'staff')::text, 'service-role changes made for a staff member name that person');
select tests.service_role();
update catalog_items set title = 'Pottery I' where slug = 'pottery';
select tests.eq((select actor_kind from audit_log order by id desc limit 1), 'system', 'webhook changes are logged as system');

-- A customer cannot pretend to be staff with the header.
select tests.login('00000000-0000-0000-0000-00000000000a');
select set_config('request.headers', '{"x-audit-actor":"00000000-0000-0000-0000-0000000000ad"}', false);
set role authenticated;
insert into waitlist_entries (account_id, catalog_item_id, participant_id)
values ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001');
reset role;
select tests.eq((select count(*) from audit_log where table_name = 'waitlist_entries'), 0::bigint,
  'a customer cannot get logged as staff by sending the header');

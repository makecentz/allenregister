-- The custom report builder runs reports described as JSON, only for admins
-- with the report_builder permission, and never runs arbitrary SQL.
insert into public.participants (id, account_id, first_name, last_name, birth_date, created_at) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000a', 'Ada', 'Lovelace', '2015-01-02', '2026-01-05'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-00000000000a', 'Alan', 'Turing', '2016-03-04', '2026-01-20'),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-00000000000b', 'Grace', 'Hopper', null, '2026-02-10');
insert into public.catalog_items (id, item_type, status, slug, title, price_cents) values
  ('10000000-0000-0000-0000-000000000001', 'class', 'published', 'pottery', 'Pottery', 30000);
insert into public.registrations (account_id, catalog_item_id, participant_id, status, price_cents) values
  ('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e3', 'confirmed', 30000),
  ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e1', 'confirmed', 25000);

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;

select tests.eq(
  (select count(*) from jsonb_array_elements(report_builder_schema()) t where t->>'name' = 'participants'),
  1::bigint, 'the schema lists tables');
select tests.eq(
  (select count(*) from jsonb_array_elements(report_builder_schema()) t where t->>'name' in ('scholarships', 'audit_log', 'staff_roles')),
  0::bigint, 'tables guarded by other permissions are hidden from an admin without them');
select tests.eq(
  (select c->'link'->>'table' from jsonb_array_elements(report_builder_schema()) t,
     jsonb_array_elements(t->'columns') c
   where t->>'name' = 'registrations' and c->>'name' = 'participant_id'),
  'participants', 'link columns say which table they point to');

select tests.eq(
  run_custom_report('{"table":"participants","columns":[{"field":"first_name"},{"field":"last_name"}],
    "filters":[{"field":"account_id","op":"eq","value":"00000000-0000-0000-0000-00000000000a"}],
    "sort":[{"column":1,"dir":"desc"}]}')->'rows',
  '[["Alan","Turing"],["Ada","Lovelace"]]'::jsonb, 'columns, filters and sort work');

select tests.eq(
  run_custom_report('{"table":"participants","columns":[{"field":"created_at","bucket":"month"},{"field":"*","agg":"count"}],
    "sort":[{"column":0}]}')->'rows',
  '[["2026-01-01",2],["2026-02-01",1]]'::jsonb, 'grouping by month with counts works');

select tests.eq(
  run_custom_report('{"table":"registrations","columns":[{"field":"participant_id.first_name"},{"field":"catalog_item_id.title"},{"field":"price_cents"}],
    "filters":[{"field":"participant_id.first_name","op":"contains","value":"gra"}]}')->'rows',
  '[["Grace","Pottery",30000]]'::jsonb, 'columns from linked tables work');
select tests.eq(
  run_custom_report('{"table":"registrations","columns":[{"field":"catalog_item_id.title"},{"field":"price_cents","agg":"sum"},{"field":"*","agg":"count"}]}')->'rows',
  '[["Pottery",55000,2]]'::jsonb, 'totals are grouped by the other columns');
select tests.eq(
  run_custom_report('{"table":"participants","columns":[{"field":"account_id.email"},{"field":"first_name"}],
    "filters":[{"field":"first_name","op":"eq","value":"Grace"}]}')->'rows',
  '[["b@example.test","Grace"]]'::jsonb, 'links to sign-in accounts show the account email');
select tests.throws($$select * from report_accounts$$, 'permission denied', 'the accounts view cannot be read directly');

select tests.eq(
  (run_custom_report('{"table":"participants","columns":[{"field":"first_name"}],"limit":2}')->>'truncated')::boolean,
  true, 'results over the limit are flagged');
select tests.eq(
  jsonb_array_length(run_custom_report('{"table":"participants","columns":[{"field":"first_name"}],"limit":2}')->'rows'),
  2, 'results stop at the limit');

select tests.eq(
  jsonb_array_length(run_custom_report('{"table":"participants","columns":[{"field":"first_name"}],
    "filters":[{"field":"birth_date","op":"is_empty"}]}')->'rows'),
  1, 'empty filters work');

select tests.throws($$select run_custom_report('{"table":"participants","columns":[{"field":"first_name; drop table participants"}]}')$$,
  'Unknown column', 'made-up column names are refused');
select tests.throws($$select run_custom_report('{"table":"pg_authid","columns":[{"field":"rolname"}]}')$$,
  'Choose a table', 'tables outside the app are refused');
select tests.throws($$select run_custom_report('{"table":"scholarships","columns":[{"field":"id"}]}')$$,
  'Choose a table', 'guarded tables are refused without their permission');
select tests.throws($$select run_custom_report('{"table":"participants","columns":[{"field":"first_name"}],
  "filters":[{"field":"birth_date","op":"eq","value":"not a date"}]}')$$,
  'does not fit', 'bad filter values get a clear message');
select tests.eq(
  jsonb_array_length(run_custom_report($j${"table":"participants","columns":[{"field":"first_name"}],
    "filters":[{"field":"last_name","op":"eq","value":"x'; drop table participants; --"}]}$j$)->'rows'),
  0, 'filter values are always quoted');

insert into saved_reports (name, spec) values ('Participants', '{"table":"participants","columns":[{"field":"first_name"}]}');
select tests.eq((select count(*) from saved_reports), 1::bigint, 'report builders can save reports');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
select tests.eq(
  (select count(*) from jsonb_array_elements(report_builder_schema()) t where t->>'name' in ('scholarships', 'audit_log')),
  2::bigint, 'the super user sees every table');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$select report_builder_schema()$$, 'permission', 'a family cannot see the schema');
select tests.throws($$select run_custom_report('{"table":"participants","columns":[{"field":"first_name"}]}')$$,
  'permission', 'a family cannot run reports');
select tests.eq((select count(*) from saved_reports), 0::bigint, 'a family cannot see saved reports');
reset role;

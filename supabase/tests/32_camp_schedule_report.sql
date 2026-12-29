-- The summer camp schedule in the report builder.
insert into catalog_items (id, item_type, status, slug, title, price_cents, starts_on, ends_on, description, metadata) values
  ('10000000-0000-0000-0000-000000000001', 'camp', 'published', 't-week-1', 'Summer Camp Week 1', 45050, '2098-06-14', '2098-06-18', 'Clay all week', '{"theme": "Clay"}'),
  ('10000000-0000-0000-0000-000000000002', 'class', 'published', 't-class', 'Pottery', 10000, '2098-06-14', '2098-06-18', null, '{}');
insert into participants (id, account_id, first_name, last_name)
select ('20000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-00000000000a', 'Kid', n::text from generate_series(1, 4) n;
insert into camper_profiles (participant_id, account_id, age_group) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '7-8'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', '7-8'),
  ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', '11-12');
insert into registrations (account_id, catalog_item_id, participant_id, status, price_cents) values
  ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'confirmed', 45050),
  ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'confirmed', 45050),
  ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003', 'draft', 45050);

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq(run_custom_report('{"table":"report_camp_schedule","columns":[{"field":"week"},{"field":"start_date"},{"field":"end_date"},{"field":"camp_group"},
  {"field":"campers"},{"field":"weekly_theme"},{"field":"description"},{"field":"tuition"}],
  "filters":[{"field":"start_date","op":"gte","value":"2098-01-01"},{"field":"week_status","op":"neq","value":"archived"}]}')->'rows',
  '[["Week 1", "2098-06-14", "2098-06-18", "Ages 5-6", 0, "Clay", "Clay all week", 450.50],
    ["Week 1", "2098-06-14", "2098-06-18", "Ages 7-8", 2, "Clay", "Clay all week", 450.50],
    ["Week 1", "2098-06-14", "2098-06-18", "Ages 9-10", 0, "Clay", "Clay all week", 450.50],
    ["Week 1", "2098-06-14", "2098-06-18", "Ages 11-12", 0, "Clay", "Clay all week", 450.50]]'::jsonb,
  'one row per week and age group in order, counting paid campers only');
select tests.throws('select * from report_camp_schedule', 'permission denied', 'the table cannot be read directly');
reset role;

insert into registrations (account_id, catalog_item_id, participant_id, status, price_cents) values
  ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004', 'confirmed', 45050);
select tests.eq((select campers from report_camp_schedule where start_date = '2098-06-14' and camp_group = 'No age group yet'), 1,
  'a paid camper with no age group is not lost');

-- Rooms: the summer chart fills every week, and a week's own chart replaces it.
insert into camp_seasons (id, year, title) values ('40000000-0000-0000-0000-000000000001', 2098, 'Summer Camp 2098');
update catalog_items set camp_season_id = '40000000-0000-0000-0000-000000000001' where slug = 't-week-1';
insert into camp_location_charts (camp_season_id, catalog_item_id, assignments) values
  ('40000000-0000-0000-0000-000000000001', null,
   '{"5-6|am|1": "Theater", "5-6|am|2": "Theater", "5-6|am|3": "Theater", "5-6|am|4": "Theater", "5-6|am|5": "Theater",
     "5-6|pm|1": "Ceramics", "5-6|pm|2": "Studio 1", "7-8|am|1": "Studio 2"}');
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
\set rooms '{"table":"report_camp_schedule","columns":[{"field":"am_location"},{"field":"pm_location"}],"filters":[{"field":"start_date","op":"eq","value":"2098-06-14"},{"field":"camp_group","op":"in","value":"Ages 5-6,Ages 7-8,Ages 9-10"}]}'
select tests.eq(run_custom_report(:'rooms')->'rows',
  '[["Theater", "Mon Ceramics, Tue Studio 1"], ["Mon Studio 2", null], [null, null]]'::jsonb, 'rooms are listed by day, or once when all week is the same');
reset role;
insert into camp_location_charts (camp_season_id, catalog_item_id, assignments) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '{"9-10|pm|5": "Theater"}');
set role authenticated;
select tests.eq(run_custom_report(:'rooms')->'rows', '[[null, null], [null, null], [null, "Fri Theater"]]'::jsonb, 'a week with its own rooms uses only those');
reset role;

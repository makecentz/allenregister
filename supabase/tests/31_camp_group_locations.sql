-- Camp location charts: staff only, no double-booking, one chart per week.
insert into camp_seasons (id, year, title, status) values
  ('40000000-0000-0000-0000-000000000001', 2031, 'Summer Camp 2031', 'published');
create function pg_temp.season() returns uuid language sql security definer as
  $$select id from public.camp_seasons where year = 2027$$;
create function pg_temp.week(n int) returns uuid language sql security definer as
  $$select id from public.catalog_items where slug = 'summer-camp-2027-week-' || n$$;

select tests.eq((select am_time_text || ' / ' || pm_time_text from camp_seasons where year = 2027),
  '8:00 AM – 12:00 PM / 1:00 PM – 4:00 PM', 'camp years start with the default AM and PM hours');

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
insert into camp_location_charts (camp_season_id, assignments) values
  (pg_temp.season(), '{"5-6|am|1": "Theater", "7-8|am|1": "Ceramics", "5-6|pm|1": "Ceramics", "7-8|am|2": "Theater"}');
insert into camp_location_charts (camp_season_id, catalog_item_id, assignments) values
  (pg_temp.season(), pg_temp.week(1), '{"5-6|am|1": "Studio 1"}');
select tests.eq((select count(*) from camp_location_charts), 2::bigint, 'staff can save a summer chart and a week chart');
select tests.eq(camp_group_location(pg_temp.week(1), '5-6', 'am', 1), 'Studio 1', 'a week with its own chart uses it');
select tests.eq(camp_group_location(pg_temp.week(1), '7-8', 'am', 1), null, 'and does not mix in the summer chart');
select tests.eq(camp_group_location(pg_temp.week(2), '5-6', 'am', 1), 'Theater', 'other weeks use the summer chart');
select tests.throws($$insert into camp_location_charts (camp_season_id, assignments) values (pg_temp.season(), '{}')$$,
  'duplicate key', 'a camp year has one summer chart');
select tests.throws($$update camp_location_charts set assignments = '{"5-6|am|1": "Theater", "7-8|am|1": "Theater"}'$$,
  'same location at the same time', 'two groups cannot share a location at the same time');
select tests.throws($$update camp_location_charts set assignments = '{"5-6|am|6": "Theater"}'$$,
  'unknown age group, day or location', 'only camp days are accepted');
select tests.throws($$update camp_location_charts set assignments = '{"5-6|am|1": "Gym"}'$$,
  'unknown age group, day or location', 'only the four locations are accepted');
select tests.throws($$insert into camp_location_charts (camp_season_id, catalog_item_id) values
  ('40000000-0000-0000-0000-000000000001', pg_temp.week(2))$$,
  'not part of this camp year', 'a week chart belongs to its own camp year');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq((select count(*) from camp_location_charts), 0::bigint, 'families cannot see locations');
select tests.throws($$insert into camp_location_charts (camp_season_id) values ('40000000-0000-0000-0000-000000000001')$$,
  'row-level security', 'families cannot add locations');
reset role;

-- Staff without the catalog permission can look but not change.
delete from staff_permissions where user_id = '00000000-0000-0000-0000-0000000000cf' and permission = 'catalog';
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq((select count(*) from camp_location_charts), 2::bigint, 'other staff can see locations');
delete from camp_location_charts;
reset role;
select tests.eq((select count(*) from camp_location_charts), 2::bigint, 'other staff cannot change locations');

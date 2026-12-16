-- Camp registration required fields: the new camper answers save, and
-- camper documents stay private to the family and staff.
insert into participants (id, account_id, first_name, last_name, birth_date) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Kid', 'A', '2018-05-01');

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into camper_profiles (participant_id, account_id, gender, completed_school_year, grade_completed, potty_trained,
  guardian_name, guardian_phone, guardian_email, emergency_name, emergency_phone, requires_medication,
  medication_name, medication_dosage, medication_frequency, physician_name, physician_phone)
values ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Girl', true, 'Kindergarten', true,
  'Parent A', '2155550101', 'a@example.com', 'Grandma A', '2155550199', true, 'Albuterol', '2 puffs', 'As needed', 'Dr. K', '2155550123');
select tests.eq((select medication_name from camper_profiles), 'Albuterol', 'a family can save the new camper answers');

insert into camper_documents (participant_id, account_id, kind, storage_path) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'immunization_record',
   '00000000-0000-0000-0000-00000000000a/11111111-2222-3333-4444-555555555555--shots.pdf');
select tests.eq((select count(*) from camper_documents), 1::bigint, 'a family can attach a document to its own child');
select tests.throws($$insert into camper_documents (participant_id, account_id, kind, storage_path) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'immunization_record',
   '00000000-0000-0000-0000-00000000000b/11111111-2222-3333-4444-555555555556--x.pdf')$$,
  'check constraint|violates', 'a document must live in the family''s own storage folder');
select tests.throws($$insert into camper_documents (participant_id, account_id, kind, storage_path) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'report_card',
   '00000000-0000-0000-0000-00000000000a/11111111-2222-3333-4444-555555555557--x.pdf')$$,
  'check constraint|violates', 'only known document kinds are accepted');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.eq((select count(*) from camper_documents), 0::bigint, 'another family cannot see a camper''s documents');
select tests.throws($$insert into camper_documents (participant_id, account_id, kind, storage_path) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'health_form',
   '00000000-0000-0000-0000-00000000000b/11111111-2222-3333-4444-555555555558--x.pdf')$$,
  'row-level security|violates', 'nobody can attach documents to another family''s child');
reset role;

-- Summer 2027 weeks: eight Monday–Friday weeks, June 14 to August 6.
select tests.eq((select count(*) from catalog_items where slug like 'summer-camp-2027-week-%'), 8::bigint,
  'eight summer 2027 camp weeks are listed');
select tests.eq((select max(ends_on)::text from catalog_items where slug like 'summer-camp-2027-week-%'), '2027-08-06',
  'the last camp day is August 6');
select tests.eq((select count(*) from catalog_items where slug like 'summer-camp-2027-week-%'
  and (extract(isodow from starts_on) <> 1 or extract(isodow from ends_on) <> 5 or price_cents <> 45000
    or (metadata->>'aftercare_price_cents')::int <> 10000)), 0::bigint,
  'every week runs Monday to Friday at $450 with $100 aftercare');

-- Age groups for rosters.
update camper_profiles set age_group = '7-8' where participant_id = '20000000-0000-0000-0000-000000000001';
select tests.eq((select age_group from camper_profiles where participant_id = '20000000-0000-0000-0000-000000000001'), '7-8',
  'a camper''s age group is saved');
select tests.throws($$update camper_profiles set age_group = '13-14'$$, 'check constraint|violates', 'only the four age groups are allowed');

-- Camp years: the 2027 weeks sit under one published camp year.
select tests.eq((select count(*) from camp_seasons where year = 2027 and status = 'published'), 1::bigint,
  'a published 2027 camp year exists');
select tests.eq((select count(*) from catalog_items c join camp_seasons s on s.id = c.camp_season_id
  where s.year = 2027 and c.slug like 'summer-camp-2027-week-%'), 8::bigint, 'all eight 2027 weeks are filed under it');
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.throws($$insert into camp_seasons (year, title) values (2028, 'Summer Camp 2028')$$,
  'row-level security|violates', 'families cannot create camp years');
reset role;

-- The 2027 camp year carries the page heading, subtitle and image.
select tests.eq((select page_title from camp_seasons where year = 2027), 'Make summer more creative.', 'the camp year keeps the page title');
select tests.eq((select image_path is not null from camp_seasons where year = 2027), true, 'the camp year keeps an image');

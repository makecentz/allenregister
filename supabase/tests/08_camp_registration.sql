-- Camp registration form: camper details stay private to the family (and
-- staff), and registrations are always priced by the database.
insert into catalog_items (id, item_type, status, slug, title, price_cents, metadata) values
  ('10000000-0000-0000-0000-000000000001', 'camp', 'published', 'week-1', 'Week 1', 35000, '{"aftercare_price_cents": 7500}'),
  ('10000000-0000-0000-0000-000000000002', 'camp', 'published', 'week-2', 'Week 2', 35000, '{}'),
  ('10000000-0000-0000-0000-000000000003', 'class', 'published', 'pottery', 'Pottery', 30000, '{"aftercare_price_cents": 7500}');
insert into participants (id, account_id, first_name, last_name, birth_date) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Kid', 'A', '2018-05-01');

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into camper_profiles (participant_id, account_id, allergies, guardian_name, guardian_phone, emergency_name, emergency_phone)
values ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Peanuts', 'Parent A', '2155550101', 'Grandma A', '2155550199');
update camper_profiles set medications = 'Inhaler' where participant_id = '20000000-0000-0000-0000-000000000001';
select tests.eq((select medications from camper_profiles), 'Inhaler', 'a family can save and update its camper''s details');

insert into registrations (id, account_id, catalog_item_id, participant_id, status, price_cents, aftercare) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'draft', 1, true),
  ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'draft', 0, true),
  ('30000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', 'draft', 0, true);
reset role;
select tests.eq((select price_cents from registrations where id = '30000000-0000-0000-0000-000000000001'), 42500,
  'a camp week with aftercare is priced as tuition plus the aftercare fee, whatever price was sent');
select tests.eq((select aftercare from registrations where id = '30000000-0000-0000-0000-000000000002'), false,
  'aftercare is dropped for a week that offers none');
select tests.eq((select price_cents from registrations where id = '30000000-0000-0000-0000-000000000002'), 35000,
  'a week without aftercare is charged tuition only');
select tests.eq((select (price_cents, aftercare)::text from registrations where id = '30000000-0000-0000-0000-000000000003'), '(30000,f)',
  'classes never take aftercare and are priced from the catalog');

select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.eq((select count(*) from camper_profiles), 0::bigint, 'another family cannot see a camper''s medical details');
update camper_profiles set allergies = 'None';
select tests.throws($$insert into camper_profiles (participant_id, account_id, guardian_name, guardian_phone, emergency_name, emergency_phone)
  values ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'X', '2155550000', 'Y', '2155550001')$$,
  'row-level security|violates', 'nobody can attach camp details to another family''s child');
reset role;
select tests.eq((select allergies from camper_profiles), 'Peanuts', 'another family cannot change a camper''s details');

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq((select count(*) from camper_profiles), 1::bigint, 'staff can read camper forms for the roster');
reset role;
select tests.logout();
set role anon;
select tests.throws($$select count(*) from camper_profiles$$, 'permission denied', 'visitors cannot read camper forms');
reset role;

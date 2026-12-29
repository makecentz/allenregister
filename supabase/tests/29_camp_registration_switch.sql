-- Turning a camp year's registration off stops families signing up or paying
-- for its weeks, and nothing else.
insert into participants (id, account_id, first_name, last_name, birth_date) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Kid', 'A', '2019-05-01');
insert into camper_profiles (participant_id, account_id, age_group, guardian_name, guardian_phone, emergency_name, emergency_phone) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '7-8', 'Parent A', '2155550101', 'Grandma A', '2155550199');
insert into catalog_items (id, item_type, status, slug, title, price_cents) values
  ('10000000-0000-0000-0000-000000000003', 'class', 'published', 'pottery', 'Pottery', 30000);
create function pg_temp.week(n int) returns uuid language sql security definer as
  $$select id from public.catalog_items where slug = 'summer-camp-2027-week-' || n$$;
update catalog_items set status = 'published' where slug like 'summer-camp-2027-week-%';

select tests.eq((select registration_open from camp_seasons where year = 2027), true, 'registration starts switched on');

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into registrations (id, account_id, catalog_item_id, participant_id, status, price_cents) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', pg_temp.week(1), '20000000-0000-0000-0000-000000000001', 'draft', 0),
  ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', pg_temp.week(2), '20000000-0000-0000-0000-000000000001', 'draft', 0);
select tests.eq((select count(*) from reserve_registration_for_payment('30000000-0000-0000-0000-000000000001')), 1::bigint,
  'families can register and start paying while it is on');
update camp_seasons set registration_open = false where year = 2027;
reset role;
select tests.eq((select registration_open from camp_seasons where year = 2027), true, 'families cannot use the switch');

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
update camp_seasons set registration_open = false where year = 2027;
reset role;
select tests.eq((select registration_open from camp_seasons where year = 2027), false, 'staff with catalog permission can switch it off');

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$insert into registrations (account_id, catalog_item_id, participant_id, status, price_cents) values
  ('00000000-0000-0000-0000-00000000000a', pg_temp.week(3), '20000000-0000-0000-0000-000000000001', 'draft', 0)$$,
  'registration is not open', 'families cannot register while it is off');
select tests.throws($$select * from reserve_registration_for_payment('30000000-0000-0000-0000-000000000002')$$,
  'registration is not open', 'an unpaid draft cannot start checkout while it is off');
insert into registrations (account_id, catalog_item_id, participant_id, status, price_cents) values
  ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', 'draft', 0);
reset role;
select tests.eq((select count(*) from registrations where catalog_item_id = '10000000-0000-0000-0000-000000000003'), 1::bigint,
  'classes are not affected');

-- The Stripe webhook runs without a signed-in customer.
select tests.logout();
update registrations set status = 'confirmed' where id = '30000000-0000-0000-0000-000000000001';
select tests.eq((select status from registrations where id = '30000000-0000-0000-0000-000000000001'), 'confirmed',
  'a payment already under way is still confirmed');

insert into waitlist_entries (account_id, catalog_item_id, participant_id, status) values
  ('00000000-0000-0000-0000-00000000000a', pg_temp.week(4), '20000000-0000-0000-0000-000000000001', 'offered');
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into registrations (id, account_id, catalog_item_id, participant_id, status, price_cents) values
  ('30000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', pg_temp.week(4), '20000000-0000-0000-0000-000000000001', 'draft', 0);
select tests.eq((select count(*) from reserve_registration_for_payment('30000000-0000-0000-0000-000000000004')), 1::bigint,
  'a waitlist spot offered by staff can still be taken');
reset role;

update camp_seasons set registration_open = true where year = 2027;
set role authenticated;
select tests.eq((select count(*) from reserve_registration_for_payment('30000000-0000-0000-0000-000000000002')), 1::bigint,
  'switching it back on lets families pay again');
reset role;

-- Camp age groups hold 15 a week; full groups and classes go to the waitlist.
insert into catalog_items (id, item_type, status, slug, title, price_cents, capacity, metadata) values
  ('10000000-0000-0000-0000-000000000001', 'camp', 'published', 'week-1', 'Week 1', 45000, null, '{"aftercare_price_cents": 10000}'),
  ('10000000-0000-0000-0000-000000000002', 'camp', 'published', 'week-2', 'Week 2', 45000, null, '{}'),
  ('10000000-0000-0000-0000-000000000003', 'class', 'published', 'pottery', 'Pottery', 30000, 1, '{}');

-- Campers 1-14 (ages 7-8) belong to B and are paid for week 1. Camper 15
-- (7-8), 16 (7-8), 17 (9-10) and 18 (no age group) belong to A; 19 (7-8) to B.
insert into participants (id, account_id, first_name, last_name, birth_date)
select ('20000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
  ('00000000-0000-0000-0000-00000000000' || case when n between 15 and 18 then 'a' else 'b' end)::uuid, 'Kid', n::text, '2019-01-01'
from generate_series(1, 19) n;
insert into camper_profiles (participant_id, account_id, age_group, guardian_name, guardian_phone, emergency_name, emergency_phone)
select id, account_id, case when last_name = '17' then '9-10' when last_name = '18' then null else '7-8' end, 'P', '2155550101', 'E', '2155550102'
from participants where last_name ~ '^\d+$';
insert into registrations (account_id, catalog_item_id, participant_id, status, price_cents)
select account_id, '10000000-0000-0000-0000-000000000001', id, 'confirmed', 45000
from participants where last_name ~ '^\d+$' and last_name::int <= 14;
\set week1 '10000000-0000-0000-0000-000000000001'
\set k15 '20000000-0000-0000-0000-000000000015'
\set k16 '20000000-0000-0000-0000-000000000016'
\set k17 '20000000-0000-0000-0000-000000000017'
\set k18 '20000000-0000-0000-0000-000000000018'
\set k19 '20000000-0000-0000-0000-000000000019'
\set r15 '30000000-0000-0000-0000-000000000015'
\set r16 '30000000-0000-0000-0000-000000000016'
\set r18 '30000000-0000-0000-0000-000000000018'

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq((select count(*) from full_camp_groups()), 0::bigint, '14 campers do not fill a group');
select tests.eq(join_waitlist_if_full(:'week1', :'k15'), 'open', 'the 15th camper can register');
insert into registrations (id, account_id, catalog_item_id, participant_id, price_cents, aftercare) values
  (:'r15', '00000000-0000-0000-0000-00000000000a', :'week1', :'k15', 0, false),
  (:'r16', '00000000-0000-0000-0000-00000000000a', :'week1', :'k16', 0, true),
  (:'r18', '00000000-0000-0000-0000-00000000000a', :'week1', :'k18', 0, false);
select tests.eq((select price_cents from reserve_registration_for_payment(:'r15')), 45000, 'the 15th camper can pay');
select tests.throws(format('select * from reserve_registration_for_payment(%L)', :'r16'), 'reached capacity',
  'a 16th camper cannot pay, even with a saved draft');
select tests.throws(format('select * from reserve_registration_for_payment(%L)', :'r18'), 'age group',
  'a camper with no age group cannot get around the limit');
select tests.eq((select string_agg(age_group, ',') from full_camp_groups()), '7-8', 'the form is told the group is full');

select tests.eq(join_waitlist_if_full(:'week1', :'k16', true), 'waitlisted', 'the 16th camper goes on the waitlist');
select tests.eq((select (status, aftercare)::text from waitlist_entries where participant_id = :'k16'), '(waiting,t)', 'with the aftercare choice kept');
select tests.eq((select count(*) from registrations where id = :'r16'), 0::bigint, 'and the unpaid draft is removed');
select tests.eq(join_waitlist_if_full(:'week1', :'k16', true), 'already_waiting', 'trying again keeps the same place');
select tests.eq(join_waitlist_if_full(:'week1', :'k17'), 'open', 'other age groups that week are unaffected');
select tests.eq(join_waitlist_if_full('10000000-0000-0000-0000-000000000002', :'k16'), 'open', 'other weeks are unaffected');
select tests.throws(format('select join_waitlist_if_full(%L, %L)', :'week1', :'k19'), 'household', 'families can only add their own children');
select tests.throws(format('select registration_has_space(%L, %L)', :'week1', :'k16'), 'permission denied', 'the internal check is not callable');
reset role;

-- A space opens: the waitlisted family is ahead of someone new.
update registrations set status = 'refunded' where participant_id = '20000000-0000-0000-0000-000000000001';
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.eq(join_waitlist_if_full(:'week1', :'k19'), 'waitlisted', 'a new family cannot jump the line when a space opens');
reset role;
update waitlist_entries set status = 'offered', offered_at = now() where participant_id = :'k19';
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq(join_waitlist_if_full(:'week1', :'k16'), 'already_waiting', 'a space offered to someone else is held for them');
reset role;
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.eq(join_waitlist_if_full(:'week1', :'k19'), 'open', 'the family offered the space can register');
update waitlist_entries set status = 'withdrawn' where participant_id = :'k19';
reset role;
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq(join_waitlist_if_full(:'week1', :'k16'), 'open', 'if they leave, the next family in line can register');
reset role;

-- Classes with a capacity work the same way.
insert into registrations (account_id, catalog_item_id, participant_id, status, price_cents) values
  ('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000003', :'k19', 'confirmed', 30000);
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq(join_waitlist_if_full('10000000-0000-0000-0000-000000000003', :'k15'), 'waitlisted', 'a full class goes to the waitlist too');
reset role;
-- Nobody joins a camp waitlist while registration is switched off.
update catalog_items set camp_season_id = (select id from camp_seasons where year = 2027) where id = :'week1';
update camp_seasons set registration_open = false where year = 2027;
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.throws(format('select join_waitlist_if_full(%L, %L)', :'week1', :'k19'), 'not open', 'no waitlist sign-ups while registration is off');
reset role;
select tests.logout();
set role anon;
select tests.throws($$select * from full_camp_groups()$$, 'permission denied', 'visitors cannot call it');
reset role;

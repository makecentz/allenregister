-- One family can never see or change another family's records, and visitors
-- who are not signed in see only the public catalog.
insert into catalog_items (id, item_type, status, slug, title, price_cents) values
  ('10000000-0000-0000-0000-000000000001', 'class', 'published', 'pottery', 'Pottery', 30000),
  ('10000000-0000-0000-0000-000000000002', 'class', 'draft', 'secret', 'Unannounced class', 30000);
insert into profiles (id, full_name) values ('00000000-0000-0000-0000-00000000000a', 'Family A')
  on conflict (id) do update set full_name = excluded.full_name;
insert into participants (id, account_id, first_name, last_name) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Kid', 'A');
insert into registrations (id, account_id, catalog_item_id, participant_id, status, price_cents) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'confirmed', 30000);
insert into orders (id, account_id, subtotal_cents) values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 2000);
insert into gift_certificates (purchaser_id, recipient_name, code, initial_amount_cents, balance_cents, status)
values ('00000000-0000-0000-0000-00000000000a', 'Grandma', 'ALAC-PRIVATE', 5000, 5000, 'issued');

select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.eq((select count(*) from profiles where id = '00000000-0000-0000-0000-00000000000a'), 0::bigint, 'another family''s profile is hidden');
select tests.eq((select count(*) from participants), 0::bigint, 'another family''s children are hidden');
select tests.eq((select count(*) from registrations), 0::bigint, 'another family''s registrations are hidden');
select tests.eq((select count(*) from orders), 0::bigint, 'another family''s orders are hidden');
select tests.eq((select count(*) from gift_certificates), 0::bigint, 'another family''s gift certificates are hidden');
update participants set first_name = 'Hacked';
select tests.throws($$insert into participants (account_id, first_name, last_name) values ('00000000-0000-0000-0000-00000000000a', 'X', 'Y')$$,
  'row-level security', 'nobody can add a child to another family');
select tests.throws($$insert into registrations (account_id, catalog_item_id, participant_id, status, price_cents) values ('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'confirmed', 0)$$,
  'row-level security|violates', 'nobody can register themselves as confirmed for free');
reset role;
select tests.eq((select first_name from participants where id = '20000000-0000-0000-0000-000000000001'), 'Kid', 'another family''s child cannot be edited');

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq((select count(*) from participants), 1::bigint, 'a family sees its own children');
select tests.eq((select count(*) from registrations), 1::bigint, 'a family sees its own registrations');
reset role;

select tests.logout();
set role anon;
select tests.eq((select count(*) from catalog_items where status <> 'published' or slug = 'secret'), 0::bigint, 'visitors see only published classes');
select tests.eq((select count(*) from catalog_items where slug = 'pottery'), 1::bigint, 'visitors can browse published classes');
select tests.throws($$select count(*) from participants$$, 'permission denied', 'visitors cannot read family records');
reset role;

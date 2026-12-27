-- Members pay the member price for classes, decided by the database.
insert into catalog_items (id, item_type, status, slug, title, audience, price_cents, metadata) values
  ('10000000-0000-0000-0000-000000000001', 'class', 'published', 't-clay', 'Clay', null, 15000, '{"member_price_cents": 14300}'),
  ('10000000-0000-0000-0000-000000000002', 'class', 'published', 't-zero', 'No member price', null, 10000, '{"member_price_cents": 0}'),
  ('10000000-0000-0000-0000-000000000003', 'camp', 'published', 't-camp', 'Camp', null, 45000, '{"member_price_cents": 100}'),
  ('10000000-0000-0000-0000-000000000004', 'membership', 'published', 't-solo', 'Solo', 'Individual', 5500, '{}'),
  ('10000000-0000-0000-0000-000000000005', 'membership', 'published', 't-family', 'Family', 'Family', 9500, '{}');
insert into participants (id, account_id, first_name, last_name, birth_date, is_account_holder) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Pat', 'A', '1985-05-01', true),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Kid', 'A', '2018-05-01', false),
  ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000b', 'Bo', 'B', '1985-05-01', true);

-- Saves a registration as the family, sending a wrong price on purpose.
create function pg_temp.price(p_account uuid, p_item int, p_person int) returns text language plpgsql as $$
declare saved text; begin
  perform tests.login(p_account);
  set local role authenticated;
  insert into public.registrations (account_id, catalog_item_id, participant_id, status, price_cents, member_price)
  values (p_account, ('10000000-0000-0000-0000-00000000000' || p_item)::uuid, ('20000000-0000-0000-0000-00000000000' || p_person)::uuid, 'draft', 1, true)
  returning price_cents || case when member_price then ' member' else '' end into saved;
  reset role;
  return saved;
end; $$;

select tests.eq(pg_temp.price('00000000-0000-0000-0000-00000000000a', 1, 2), '15000', 'without a membership a class costs the standard price');
insert into memberships (account_id, catalog_item_id, starts_at, expires_at)
values ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000004', now() - interval '1 day', now() + interval '1 year');
select tests.eq(pg_temp.price('00000000-0000-0000-0000-00000000000a', 1, 1), '14300 member', 'an individual member pays the member price');
delete from registrations where participant_id = '20000000-0000-0000-0000-000000000002';
select tests.eq(pg_temp.price('00000000-0000-0000-0000-00000000000a', 1, 2), '15000', 'an individual plan does not cover the rest of the household');
select tests.eq(pg_temp.price('00000000-0000-0000-0000-00000000000a', 2, 1), '10000', 'a member price of zero is ignored');
select tests.eq(pg_temp.price('00000000-0000-0000-0000-00000000000a', 3, 1), '45000', 'camp stays at the standard price');
select tests.eq(pg_temp.price('00000000-0000-0000-0000-00000000000b', 1, 3), '15000', 'another account gets no member price');

-- The kid's draft was saved at the standard price. Then the family joins.
insert into memberships (account_id, catalog_item_id, starts_at, expires_at)
values ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000005', now() - interval '1 day', now() + interval '1 year');
select id as kid from registrations where participant_id = '20000000-0000-0000-0000-000000000002' and catalog_item_id = '10000000-0000-0000-0000-000000000001' \gset
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq((select price_cents from my_draft_registration_prices() where registration_id = :'kid'), 14300, 'the cart shows the price a family plan now gives');
select tests.eq((select price_cents from reserve_registration_for_payment(:'kid')), 14300, 'and payment starts at that price');
reset role;
select tests.eq((select member_price from registrations where id = :'kid'), true, 'the registration records that it used the member price');

-- The membership ends before the family pays.
update registrations set status = 'draft', checkout_expires_at = null where id = :'kid';
update memberships set expires_at = now() - interval '1 hour';
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq((select price_cents from reserve_registration_for_payment(:'kid')), 15000, 'an expired membership goes back to the standard price');
reset role;
select tests.eq((select price_cents from registrations where id = :'kid'), 15000, 'which is what the registration records');

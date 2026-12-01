-- Event sessions: doors-open time, show start, optional end date.
insert into catalog_items (id, item_type, status, slug, title, price_cents) values
  ('19000000-0000-0000-0000-000000000001', 'event', 'published', 'concert', 'Concert', 0);

insert into catalog_sessions (id, catalog_item_id, starts_at, doors_open_at) values
  ('19100000-0000-0000-0000-000000000001', '19000000-0000-0000-0000-000000000001', '2027-01-09 19:00-05', '2027-01-09 18:30-05');
select tests.eq((select ends_at from catalog_sessions where id = '19100000-0000-0000-0000-000000000001'), null::timestamptz, 'end date is optional');
select tests.eq((select doors_open_at from catalog_sessions where id = '19100000-0000-0000-0000-000000000001'), '2027-01-09 18:30-05'::timestamptz, 'doors time is stored');

select tests.throws($$insert into catalog_sessions (catalog_item_id, starts_at, doors_open_at) values ('19000000-0000-0000-0000-000000000001', '2027-01-10 19:00-05', '2027-01-10 19:30-05')$$, 'catalog_sessions_doors_before_start', 'doors cannot open after the show starts');
select tests.throws($$insert into catalog_sessions (catalog_item_id, starts_at, ends_at) values ('19000000-0000-0000-0000-000000000001', '2027-01-10 19:00-05', '2027-01-10 18:00-05')$$, 'catalog_sessions_ends_after_start', 'end must be after start');

-- Existing sessions with a start and end still work.
insert into catalog_sessions (catalog_item_id, starts_at, ends_at) values
  ('19000000-0000-0000-0000-000000000001', '2027-01-11 19:00-05', '2027-01-11 21:00-05');
select tests.eq((select count(*) from catalog_sessions where catalog_item_id = '19000000-0000-0000-0000-000000000001'), 2::bigint, 'sessions with an end time still insert');

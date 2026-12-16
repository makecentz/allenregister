-- Summer Camp 2027: eight Monday–Friday weeks from June 14 to August 6, each
-- $450 with optional $100 aftercare. Safe to run again: weeks are matched by
-- slug and their dates and prices refreshed. Older camp weeks are left as
-- they are; archive any you no longer want from Admin > Summer camp.
insert into public.catalog_items
  (item_type, status, slug, title, audience, starts_on, ends_on, location, price_cents,
   requires_registration, published_at, sort_order, metadata)
select 'camp', 'published', 'summer-camp-2027-week-' || n, 'Summer Camp Week ' || n, 'Youth',
  starts_on, starts_on + 4, 'Allens Lane Art Center', 45000, true, now(), n,
  jsonb_build_object(
    'schedule_text', schedule_text,
    'age_range', 'Ages 5–12',
    'early_bird_price_cents', 45000,
    'aftercare_price_cents', 10000,
    'beforecare_text', '8:30–9:30 AM included'
  )
from (values
  (1, date '2027-06-14', 'June 14–18 · Mon–Fri'),
  (2, date '2027-06-21', 'June 21–25 · Mon–Fri'),
  (3, date '2027-06-28', 'June 28 – July 2 · Mon–Fri'),
  (4, date '2027-07-05', 'July 5–9 · Mon–Fri'),
  (5, date '2027-07-12', 'July 12–16 · Mon–Fri'),
  (6, date '2027-07-19', 'July 19–23 · Mon–Fri'),
  (7, date '2027-07-26', 'July 26–30 · Mon–Fri'),
  (8, date '2027-08-02', 'August 2–6 · Mon–Fri')
) as weeks(n, starts_on, schedule_text)
on conflict (slug) do update set
  starts_on = excluded.starts_on,
  ends_on = excluded.ends_on,
  price_cents = excluded.price_cents,
  metadata = public.catalog_items.metadata || excluded.metadata,
  updated_at = now();

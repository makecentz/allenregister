-- Promo codes, scholarships, gift certificate stacking and payment plans.
insert into catalog_items (id, item_type, status, slug, title, price_cents) values
  ('10000000-0000-0000-0000-000000000001', 'class', 'published', 'pottery', 'Pottery', 30000),
  ('10000000-0000-0000-0000-000000000002', 'product', 'published', 'clay', 'Clay', 2000),
  ('10000000-0000-0000-0000-000000000003', 'membership', 'published', 'member', 'Member', 5000);
insert into participants (id, account_id, first_name, last_name) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Kid', 'A');
insert into registrations (id, account_id, catalog_item_id, participant_id, status, price_cents) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'pending_payment', 30000);
insert into orders (id, account_id, subtotal_cents) values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 9000),
  ('40000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 2000);
insert into order_items (order_id, catalog_item_id, title, item_type, unit_amount_cents, quantity) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'Clay', 'product', 2000, 2),
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'Member', 'membership', 5000, 1),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'Clay', 'product', 2000, 1);
insert into promo_codes (code, discount_type, percent_off, applies_to, max_per_account) values ('SHOP10', 'percent', 10, array['product'], 1);
insert into promo_codes (code, discount_type, amount_off_cents, max_redemptions) values ('FIVE', 'fixed', 500, 1);
insert into promo_codes (code, discount_type, percent_off, ends_at) values ('OLD', 'percent', 50, now() - interval '1 day');
insert into promo_codes (code, discount_type, percent_off, min_subtotal_cents) values ('BIG', 'percent', 5, 50000);

-- Promo codes
select tests.eq(
  (select promo_cents from reserve_checkout_discounts('00000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-000000000001', null, 'shop10')),
  400, 'a product-only code discounts only the products, and codes are case-insensitive');
select reserve_checkout_discounts('00000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-000000000001', null, 'SHOP10');
select tests.eq((select count(*) from discount_applications where status = 'reserved'), 1::bigint,
  'retrying checkout replaces the earlier hold instead of stacking');
select tests.throws($$select reserve_checkout_discounts('00000000-0000-0000-0000-00000000000a', null, '30000000-0000-0000-0000-000000000001', 'OLD')$$,
  'not valid', 'an expired code is rejected');
select tests.throws($$select reserve_checkout_discounts('00000000-0000-0000-0000-00000000000a', null, '30000000-0000-0000-0000-000000000001', 'SHOP10')$$,
  'does not apply', 'a product code is rejected on a class');
select tests.throws($$select reserve_checkout_discounts('00000000-0000-0000-0000-00000000000a', null, '30000000-0000-0000-0000-000000000001', 'BIG')$$,
  'larger purchase', 'a minimum purchase is enforced');
select tests.throws($$select reserve_checkout_discounts('00000000-0000-0000-0000-00000000000b', '40000000-0000-0000-0000-000000000001', null, 'FIVE')$$,
  'not found', 'nobody can apply a code to another family''s order');

-- Scholarships: families apply, only administrators decide.
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into scholarships (account_id, household_size, income_range, requested_percent, reason)
values ('00000000-0000-0000-0000-00000000000a', 4, 'under_35k', 50, 'We would love for our child to take pottery this winter.');
select tests.throws($$update scholarships set status = 'approved', award_percent = 100, award_budget_cents = 99999, valid_until = '2030-01-01'$$,
  'permission denied|row-level security', 'a family cannot approve its own scholarship');
reset role;
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq((select count(*) from scholarships), 0::bigint, 'staff who are not administrators cannot see applications');
reset role;
select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
update scholarships set status = 'approved', award_percent = 50, award_budget_cents = 10000, valid_until = current_date + 30;
select tests.eq((select status from scholarships), 'approved', 'an administrator can approve');
reset role;
select tests.logout();

-- $300 class with FIVE ($5) and a 50% scholarship capped at $100.
select tests.eq(
  (select row(promo_cents, scholarship_cents)::text from reserve_checkout_discounts('00000000-0000-0000-0000-00000000000a', null, '30000000-0000-0000-0000-000000000001', 'FIVE')),
  '(500,10000)', 'promo first, then the scholarship up to its remaining budget');
select tests.throws($$select reserve_checkout_discounts('00000000-0000-0000-0000-00000000000b', '40000000-0000-0000-0000-000000000002', null, 'FIVE')$$,
  'reached its limit', 'a held code counts toward its redemption limit');

-- A gift certificate pays only what is left after discounts.
insert into gift_certificates (purchaser_id, recipient_name, code, initial_amount_cents, balance_cents, status)
values ('00000000-0000-0000-0000-00000000000b', 'A', 'ALAC-TEST', 25000, 25000, 'issued');
select tests.eq((select amount_cents from reserve_gift_certificate_redemption('ALAC-TEST', null, '30000000-0000-0000-0000-000000000001')),
  19500, 'gift certificate covers $300 - $5 - $100 = $195');
select tests.eq(finalize_checkout_discounts(null, '30000000-0000-0000-0000-000000000001'), 10500, 'discounts are applied once paid');
select tests.eq((select discount_cents from registrations), 10500, 'the registration records its discount');
select tests.eq((select used_cents from scholarships), 10000, 'the scholarship budget is used up');
select finalize_gift_certificate_redemption(null, '30000000-0000-0000-0000-000000000001');
select tests.eq((select balance_cents from gift_certificates), 5500, 'the gift certificate keeps its remaining balance');
select release_checkout_discounts('40000000-0000-0000-0000-000000000001', null);
select tests.eq((select string_agg(distinct status, ',') from discount_applications where order_id = '40000000-0000-0000-0000-000000000001'), 'released',
  'an abandoned checkout releases its promo hold');

-- Payment plans
insert into payment_plans (id, account_id, registration_id, total_cents, installment_count, installment_cents, first_payment_cents)
values ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-000000000001', 10000, 3, 3333, 3334);
select tests.eq(record_payment_plan_installment('50000000-0000-0000-0000-000000000001', 'in_1', 3334, 'sub_1', now() + interval '1 month'), 'recorded', 'first installment recorded');
select tests.eq(record_payment_plan_installment('50000000-0000-0000-0000-000000000001', 'in_1', 3334, 'sub_1', now() + interval '1 month'), 'duplicate', 'a repeated Stripe invoice is ignored');
select record_payment_plan_installment('50000000-0000-0000-0000-000000000001', 'in_2', 3333, 'sub_1', now() + interval '2 month');
select tests.eq(record_payment_plan_installment('50000000-0000-0000-0000-000000000001', 'in_3', 3333, 'sub_1', null), 'completed', 'the last installment completes the plan');
select tests.eq((select row(status, paid_count, paid_cents)::text from payment_plans), '(completed,3,10000)', 'the plan adds up to the total');

-- Privileged functions are closed to signed-in customers.
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$select reserve_checkout_discounts('00000000-0000-0000-0000-00000000000a', null, '30000000-0000-0000-0000-000000000001', null)$$,
  'permission denied', 'customers cannot reserve discounts directly');
select tests.throws($$select record_payment_plan_installment('50000000-0000-0000-0000-000000000001', 'in_x', 1, 'sub_1', null)$$,
  'permission denied', 'customers cannot record payments');
reset role;

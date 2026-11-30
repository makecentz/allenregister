-- Household account credit: unused classes become credit, credit is spent at
-- checkout, and staff can adjust it.
insert into catalog_items (id, item_type, status, slug, title, price_cents, capacity) values
  ('10000000-0000-0000-0000-000000000001', 'class', 'published', 'pottery', 'Pottery', 20000, 1),
  ('10000000-0000-0000-0000-000000000002', 'class', 'published', 'drawing', 'Drawing', 15000, null),
  ('10000000-0000-0000-0000-000000000003', 'product', 'published', 'clay', 'Clay', 3000, null);
insert into participants (id, account_id, first_name, last_name, birth_date) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Kid', 'A', '2016-04-01'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Sib', 'A', '2018-04-01');
insert into registrations (id, account_id, catalog_item_id, participant_id, status, price_cents) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'confirmed', 20000),
  ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'pending_payment', 15000),
  ('30000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'draft', 15000);
insert into orders (id, account_id, subtotal_cents) values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 3000),
  ('40000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 3000);

-- Only staff can issue credit.
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$select convert_registration_to_credit('30000000-0000-0000-0000-000000000001', 20000, 'mine')$$,
  'Only staff', 'a family cannot turn its own class into credit');
select tests.throws($$select adjust_account_credit('00000000-0000-0000-0000-00000000000a', 50000, 'free money')$$,
  'Only staff', 'a family cannot add credit');
select tests.throws($$insert into account_credit_entries (account_id, amount_cents, kind) values ('00000000-0000-0000-0000-00000000000a', 100, 'staff_adjustment')$$,
  'permission denied|row-level security', 'a family cannot write the ledger directly');
reset role;

-- Staff convert the unused class.
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.throws($$select convert_registration_to_credit('30000000-0000-0000-0000-000000000001', 25000, 'too much')$$,
  'between', 'credit cannot exceed the class price');
select tests.throws($$select convert_registration_to_credit('30000000-0000-0000-0000-000000000002', 15000, 'unpaid')$$,
  'confirmed', 'an unpaid registration cannot become credit');
select convert_registration_to_credit('30000000-0000-0000-0000-000000000001', 20000, 'Family moved the class to spring');
select tests.eq((select status from registrations where id = '30000000-0000-0000-0000-000000000001'), 'cancelled',
  'the class registration is cancelled, freeing the seat');
select tests.throws($$select convert_registration_to_credit('30000000-0000-0000-0000-000000000001', 20000, 'again')$$,
  'confirmed', 'the same class cannot be credited twice');
select tests.eq((select row(balance_cents, available_cents)::text from account_credit_summary('00000000-0000-0000-0000-00000000000a')),
  '(20000,20000)', 'the household has $200 of credit');
select tests.throws($$select adjust_account_credit('00000000-0000-0000-0000-00000000000a', -50000, 'Correction')$$,
  'below zero', 'staff cannot take the balance below zero');
select tests.throws($$select adjust_account_credit('00000000-0000-0000-0000-00000000000a', 500, '')$$,
  'reason', 'an adjustment needs a reason');
select adjust_account_credit('00000000-0000-0000-0000-00000000000a', 1000, 'Goodwill for the cancelled class');
reset role;

-- Families see their own credit, not other families'.
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq((select sum(amount_cents)::integer from account_credit_entries), 21000, 'the family sees its ledger');
reset role;
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.eq((select count(*) from account_credit_entries), 0::bigint, 'another family sees nothing');
select tests.throws($$select * from account_credit_summary('00000000-0000-0000-0000-00000000000a')$$,
  'Not allowed', 'another family cannot read the balance');
reset role;

-- Checkout: the sibling's class uses credit, then the shop order uses the rest.
select tests.service_role();
select tests.eq(reserve_account_credit('00000000-0000-0000-0000-00000000000a', null, '30000000-0000-0000-0000-000000000002'), 15000,
  'credit covers the whole $150 class');
select tests.eq(reserve_account_credit('00000000-0000-0000-0000-00000000000a', null, '30000000-0000-0000-0000-000000000002'), 15000,
  'retrying checkout replaces the hold instead of stacking');
select tests.eq((select available_cents from account_credit_summary('00000000-0000-0000-0000-00000000000a')), 6000,
  'held credit is not available twice');
select tests.eq(reserve_account_credit('00000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-000000000001', null), 3000,
  'credit pays for a shop order too');
select tests.eq(reserve_account_credit('00000000-0000-0000-0000-00000000000a', null, '30000000-0000-0000-0000-000000000003'), 3000,
  'only the remaining $30 can be held for a third purchase');
select release_account_credit(null, '30000000-0000-0000-0000-000000000003');
select tests.throws($$select reserve_account_credit('00000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-000000000002', null)$$,
  'not found', 'credit cannot be spent on another family''s order');
select finalize_account_credit(null, '30000000-0000-0000-0000-000000000002');
select finalize_account_credit('40000000-0000-0000-0000-000000000001', null);
select tests.eq((select row(balance_cents, available_cents)::text from account_credit_summary('00000000-0000-0000-0000-00000000000a')),
  '(3000,3000)', 'payments are recorded in the ledger');
select tests.eq(finalize_account_credit('40000000-0000-0000-0000-000000000001', null), 'applied', 'a repeated webhook is harmless');
select tests.eq((select count(*) from account_credit_entries where kind = 'checkout'), 2::bigint, 'and does not spend credit twice');
select tests.eq((select count(*) from audit_log where table_name = 'account_credit_entries'), 4::bigint, 'every credit change is in the audit log');
select tests.logout();

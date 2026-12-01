-- Scholarship applications from the public page, approved as account credit.
insert into participants (id, account_id, first_name, last_name, birth_date) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Kid', 'A', '2016-04-01');
insert into public.staff_permissions (user_id, permission) values
  ('00000000-0000-0000-0000-0000000000cf', 'scholarships');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000ee', 'no-scholarships@example.test');
insert into public.staff_roles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000ee', 'admin');
insert into public.staff_permissions (user_id, permission) values
  ('00000000-0000-0000-0000-0000000000ee', 'account_credit');

-- A family applies with the new questions.
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into scholarships (
  id, account_id, participant_id, students, program_interest, household_size, income_range,
  annual_income_cents, requested_percent, reason, contact_email, guardian_names, guardian_phone,
  proof_of_income, circumstances
) values (
  '50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
  '20000000-0000-0000-0000-000000000001',
  '[{"participant_id":"20000000-0000-0000-0000-000000000001","first_name":"Kid","last_name":"A","birth_date":"2016-04-01"}]',
  'Summer camp', 4, '35k_60k', 4200000, 100, 'Kid loves to paint and draw every day.',
  'a@example.test', 'Pat A', '215-555-0100', 'mail', 'Recently lost a job.'
);
select tests.eq((select status from scholarships where id = '50000000-0000-0000-0000-000000000001'),
  'submitted', 'the application is waiting for review');
select tests.throws($$insert into scholarships (account_id, household_size, income_range, requested_percent, reason, award_type)
  values ('00000000-0000-0000-0000-00000000000a', 2, 'under_35k', 50, 'Trying to give myself an award.', 'credit')$$,
  'row-level security', 'a family cannot submit an application with award fields');
select tests.throws($$insert into scholarships (account_id, household_size, income_range, requested_percent, reason, proof_of_income)
  values ('00000000-0000-0000-0000-00000000000a', 2, 'under_35k', 50, 'A valid length reason here.', 'email')$$,
  'proof_of_income', 'proof of income must be mail or drop off');
select tests.throws($$select approve_scholarship_credit('50000000-0000-0000-0000-000000000001', 50000)$$,
  'Scholarships permission', 'a family cannot approve its own application');
reset role;

-- Another family cannot see it.
select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.eq((select count(*) from scholarships), 0::bigint, 'another family sees no applications');
reset role;

-- Staff without the Scholarships permission cannot approve.
select tests.login('00000000-0000-0000-0000-0000000000ee');
set role authenticated;
select tests.throws($$select approve_scholarship_credit('50000000-0000-0000-0000-000000000001', 50000)$$,
  'Scholarships permission', 'an admin without the Scholarships permission cannot approve');
reset role;

-- Staff with the permission approve it as account credit.
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.throws($$select approve_scholarship_credit('50000000-0000-0000-0000-000000000001', 0)$$,
  'between', 'the award must be more than zero');
select tests.throws($$select approve_scholarship_credit('50000000-0000-0000-0000-000000000001', 50000, '2027-08-31', '2027-06-01')$$,
  'end after', 'the award period must end after it starts');
select approve_scholarship_credit('50000000-0000-0000-0000-000000000001', 45000, '2027-06-14', '2027-08-06', 'Enjoy camp!');
select tests.eq((select row(status, award_type, award_budget_cents, award_percent, valid_until, period_start)::text
  from scholarships where id = '50000000-0000-0000-0000-000000000001'),
  '(approved,credit,45000,,,2027-06-14)', 'the application is approved as a $450 credit award');
select tests.eq((select row(kind, amount_cents, scholarship_id)::text from account_credit_entries
  where account_id = '00000000-0000-0000-0000-00000000000a'),
  '(scholarship,45000,50000000-0000-0000-0000-000000000001)', 'the award is on the account credit ledger');
select tests.eq((select row(balance_cents, available_cents)::text from account_credit_summary('00000000-0000-0000-0000-00000000000a')),
  '(45000,45000)', 'the family has $450 of credit');
select tests.throws($$select approve_scholarship_credit('50000000-0000-0000-0000-000000000001', 45000)$$,
  'waiting for review', 'an application cannot be approved twice');
reset role;
select tests.eq((select count(*) from audit_log where table_name = 'account_credit_entries'
    and actor_id = '00000000-0000-0000-0000-0000000000cf'), 1::bigint,
  'the credit is written to the audit log with the approver');

-- A credit award is never used as a percentage discount at checkout.
insert into catalog_items (id, item_type, status, slug, title, price_cents) values
  ('10000000-0000-0000-0000-000000000001', 'camp', 'published', 'camp-week', 'Camp week', 30000);
insert into registrations (id, account_id, catalog_item_id, participant_id, status, price_cents) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
   '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'pending_payment', 30000);
select tests.eq((select scholarship_cents from reserve_checkout_discounts(
    '00000000-0000-0000-0000-00000000000a', null, '30000000-0000-0000-0000-000000000001')),
  0, 'the percentage scholarship discount ignores credit awards');
select tests.eq(reserve_account_credit('00000000-0000-0000-0000-00000000000a', null, '30000000-0000-0000-0000-000000000001'),
  30000, 'the scholarship credit pays for the camp week');

-- Ledger rules.
select tests.throws($$insert into account_credit_entries (account_id, amount_cents, kind) values ('00000000-0000-0000-0000-00000000000a', 100, 'scholarship')$$,
  'account_credit_entries_scholarship_check', 'a scholarship credit must name its scholarship');

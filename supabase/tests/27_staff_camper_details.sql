-- Staff fill in a camper's form from the customer's page.
insert into participants (id, account_id, first_name, last_name, birth_date, is_account_holder) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Kid', 'A', '2018-05-01', false),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Pat', 'A', '1985-05-01', true);
insert into customer_details (id, phone) values
  ('00000000-0000-0000-0000-00000000000a', '215-555-0101'), ('00000000-0000-0000-0000-00000000000b', '215-555-0202');

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select save_camper_details('20000000-0000-0000-0000-000000000001', ' Kit ', 'A', '2018-05-02', '{"allergies": "Peanuts", "account_id": "00000000-0000-0000-0000-00000000000b"}');
select tests.eq((select (allergies, guardian_name, photo_permission, account_id)::text from camper_profiles),
  '(Peanuts,,,00000000-0000-0000-0000-00000000000a)', 'staff can save a few answers, and the camper stays with their own family');
select tests.eq((select (first_name, birth_date)::text from participants where not is_account_holder), '(Kit,2018-05-02)', 'and correct the name and birth date');
select save_camper_details('20000000-0000-0000-0000-000000000001', 'Kit', 'A', '2018-05-02', '{"allergies": "None", "photo_permission": true}');
select tests.eq((select (allergies, photo_permission)::text from camper_profiles), '(None,t)', 'a second save updates the same form');
select tests.throws($$select save_camper_details('20000000-0000-0000-0000-000000000001', '', 'A', null, '{}')$$, 'first and last name', 'a name is required');
select tests.throws($$select save_camper_details('20000000-0000-0000-0000-000000000002', 'Pat', 'A', null, '{}')$$, 'not found', 'the account holder is not a camper');
reset role;
select tests.eq((select count(*)::int from audit_log where table_name in ('camper_profiles', 'participants')
  and actor_id = '00000000-0000-0000-0000-0000000000cf'), 3, 'staff changes are logged');

delete from staff_permissions where user_id = '00000000-0000-0000-0000-0000000000cf' and permission = 'customers';
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.throws($$select save_camper_details('20000000-0000-0000-0000-000000000001', 'X', 'A', null, '{}')$$, 'permission', 'staff without Customers cannot');
reset role;
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$select save_camper_details('20000000-0000-0000-0000-000000000001', 'X', 'A', null, '{}')$$, 'permission', 'families cannot use the staff form');
select tests.eq(my_phone_number(), '215-555-0101', 'a family gets only its own phone number');
reset role;
select tests.logout();
set role anon;
select tests.throws($$select my_phone_number()$$, 'permission denied', 'visitors get none');
reset role;

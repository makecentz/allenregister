-- Staff can flag an account, keep notes on it and unflag it. The customer only
-- learns that their own account is flagged, never why.
update auth.users set raw_user_meta_data = '{"full_name":"Bea Meta"}' where id = '00000000-0000-0000-0000-00000000000b';
insert into public.profiles (id, full_name) values ('00000000-0000-0000-0000-00000000000a', 'Ann Parent')
on conflict (id) do update set full_name = excluded.full_name;
insert into public.participants (id, account_id, first_name, last_name, birth_date) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000a', 'Kid', 'Parent', '2018-01-02');
insert into public.camper_profiles (participant_id, account_id, guardian_name, guardian_phone, guardian_email, emergency_name, emergency_phone)
values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000a', 'Ann Parent', '(215) 555-0142', 'ann.home@example.test', 'Gran', '215-555-0199');

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq((select email from find_customer_accounts('ann par')), 'a@example.test', 'finds an account by name');
select tests.eq((select full_name from find_customer_accounts(' B@EXAMPLE.test ')), 'Bea Meta', 'finds an account by email, even with no profile yet');
select tests.eq((select email from find_customer_accounts('215.555.0142')), 'a@example.test', 'finds an account by phone however it is typed');
select tests.eq((select email from find_customer_accounts('+1 215 555 0142')), 'a@example.test', 'a leading 1 is ignored');
select tests.eq((select count(*) from find_customer_accounts('%')), 0::bigint, 'wildcards are plain text');
select tests.eq((select count(*) from find_customer_accounts('')), 0::bigint, 'nobody is flagged to begin with');

select tests.throws($$select flag_account('00000000-0000-0000-0000-00000000000a', '  ')$$, 'Add a note', 'flagging needs a note');
select tests.throws($$select flag_account('00000000-0000-0000-0000-0000000000ad', 'x')$$, 'Staff accounts', 'staff cannot be flagged');
select tests.throws($$select unflag_account('00000000-0000-0000-0000-00000000000a')$$, 'not flagged', 'only a flagged account can be unflagged');
select flag_account('00000000-0000-0000-0000-00000000000a', 'Balance due from spring');
select tests.throws($$select flag_account('00000000-0000-0000-0000-00000000000a', 'again')$$, 'already flagged', 'an account is flagged once at a time');
select add_account_note('00000000-0000-0000-0000-00000000000a', 'Left a voicemail');
select tests.eq((select count(*) from account_notes), 2::bigint, 'staff can read the notes');
select tests.eq((select account_id from find_customer_accounts('')), '00000000-0000-0000-0000-00000000000a'::uuid, 'an empty search lists flagged accounts');
select tests.eq((select flagged_at is not null from find_customer_accounts(p_account_id => '00000000-0000-0000-0000-00000000000a')), true, 'one account can be looked up');
select tests.throws($$delete from account_notes$$, 'permission denied', 'notes cannot be deleted');
select tests.throws($$update account_flags set cleared_at = now()$$, 'permission denied', 'flags change only through the functions');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq(my_account_on_hold(), true, 'the flagged customer is on hold');
select tests.eq((select count(*) from account_notes), 0::bigint, 'the customer cannot read the notes');
select tests.eq((select count(*) from account_flags), 0::bigint, 'the customer cannot read the flag');
select tests.throws($$select unflag_account('00000000-0000-0000-0000-00000000000a')$$, 'permission', 'the customer cannot unflag themselves');
select tests.throws($$select * from find_customer_accounts('b')$$, 'permission', 'the customer cannot look people up');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.eq(my_account_on_hold(), false, 'other customers are not on hold');
reset role;

-- Without the customers permission, staff cannot see or use any of it.
delete from public.staff_permissions where user_id = '00000000-0000-0000-0000-0000000000cf' and permission = 'customers';
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq((select count(*) from account_notes), 0::bigint, 'notes need the customers permission');
select tests.throws($$select add_account_note('00000000-0000-0000-0000-00000000000a', 'x')$$, 'permission', 'adding notes needs the customers permission');
select tests.eq((select count(*) from jsonb_array_elements(report_builder_schema()) t where t->>'name' in ('account_notes', 'account_flags')),
  0::bigint, 'custom reports hide flags and notes too');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
select unflag_account('00000000-0000-0000-0000-00000000000a');
select tests.eq((select kind from account_notes where author_id = '00000000-0000-0000-0000-0000000000ad'), 'unflagged', 'unflagging is kept in the notes');
select flag_account('00000000-0000-0000-0000-00000000000a', 'Second time');
select tests.eq((select count(*) from account_flags), 2::bigint, 'an account can be flagged again later');
reset role;
select tests.eq((select count(*) from audit_log where table_name = 'account_flags'), 3::bigint, 'flag changes are in the audit log');

-- Someone who becomes staff is never locked out.
insert into public.staff_roles (user_id, role) values ('00000000-0000-0000-0000-00000000000a', 'admin');
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq(my_account_on_hold(), false, 'staff are never on hold');
reset role;

-- The super user can list admins with their emails and find accounts by
-- email; nobody else can.
insert into public.profiles (id, full_name) values ('00000000-0000-0000-0000-0000000000cf', 'Pat Staff')
on conflict (id) do update set full_name = excluded.full_name;

select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
select tests.eq((select count(*) from staff_directory()), 2::bigint, 'the super user sees every staff account');
select tests.eq((select email from staff_directory() where user_id = '00000000-0000-0000-0000-0000000000cf'),
  'staff@example.test', 'emails come from the accounts');
select tests.eq((select full_name from staff_directory() where user_id = '00000000-0000-0000-0000-0000000000cf'),
  'Pat Staff', 'names come from profiles');
select tests.eq((select 'orders' = any(permissions) from staff_directory() where user_id = '00000000-0000-0000-0000-0000000000cf'),
  true, 'permissions are listed');
select tests.eq(find_account_by_email('  B@Example.test '), '00000000-0000-0000-0000-00000000000b'::uuid,
  'accounts are found by email, ignoring case and spaces');
select tests.eq(find_account_by_email('nobody@example.test') is null, true, 'an unknown email finds nothing');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.throws($$select * from staff_directory()$$, 'Only the super user', 'an admin cannot list staff');
select tests.throws($$select find_account_by_email('a@example.test')$$, 'Only the super user', 'an admin cannot look up accounts');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$select * from staff_directory()$$, 'Only the super user', 'a family cannot list staff');
reset role;

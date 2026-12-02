-- The super user can rename an admin, change their sign-in email and log a
-- password reset; nobody else can, and only staff accounts can be changed.
select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
select update_staff_account('00000000-0000-0000-0000-0000000000cf', '  Pat Staff ', ' Pat@Example.TEST ');
select tests.eq((select full_name from staff_directory() where user_id = '00000000-0000-0000-0000-0000000000cf'),
  'Pat Staff', 'the name is saved');
select tests.eq((select email from staff_directory() where user_id = '00000000-0000-0000-0000-0000000000cf'),
  'pat@example.test', 'the sign-in email is changed');
select tests.throws($$select update_staff_account('00000000-0000-0000-0000-0000000000cf', 'Pat', 'a@example.test')$$,
  'Another account already uses', 'an email that belongs to someone else is refused');
select tests.throws($$select update_staff_account('00000000-0000-0000-0000-0000000000cf', 'Pat', 'not-an-email')$$,
  'valid email', 'a bad email is refused');
select tests.throws($$select update_staff_account('00000000-0000-0000-0000-0000000000cf', '  ', 'pat@example.test')$$,
  'Enter a name', 'a blank name is refused');
select tests.throws($$select update_staff_account('00000000-0000-0000-0000-00000000000a', 'Hacked', 'x@example.test')$$,
  'not an admin', 'a family account cannot be changed here');
select tests.eq(record_staff_password_reset('00000000-0000-0000-0000-0000000000cf'), 'pat@example.test',
  'a password reset returns the admin''s email');
reset role;
select tests.eq((select count(*) from audit_log where table_name = 'staff_accounts'
  and record_id = '00000000-0000-0000-0000-0000000000cf'
  and actor_id = '00000000-0000-0000-0000-0000000000ad'), 2::bigint, 'both changes are in the audit log');
select tests.eq((select changes->'email'->>0 from audit_log where table_name = 'staff_accounts' and changes ? 'email'),
  'staff@example.test', 'the old email is recorded');

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.throws($$select update_staff_account('00000000-0000-0000-0000-0000000000ad', 'Me', 'me@example.test')$$,
  'Only the super user', 'an admin cannot change other accounts');
select tests.throws($$select record_staff_password_reset('00000000-0000-0000-0000-0000000000ad')$$,
  'Only the super user', 'an admin cannot reset passwords');
reset role;

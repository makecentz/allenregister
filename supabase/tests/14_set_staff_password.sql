-- The super user can set an admin's password directly; nobody else can.
select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
select set_staff_password('00000000-0000-0000-0000-0000000000cf', 'new-secret-123');
select tests.throws($$select set_staff_password('00000000-0000-0000-0000-0000000000cf', 'short')$$,
  'at least 8', 'a short password is refused');
select tests.throws($$select set_staff_password('00000000-0000-0000-0000-00000000000a', 'new-secret-123')$$,
  'not an admin', 'a family account''s password cannot be set here');
reset role;
select tests.eq((select encrypted_password = extensions.crypt('new-secret-123', encrypted_password)
  from auth.users where id = '00000000-0000-0000-0000-0000000000cf'), true, 'the new password works');
select tests.eq((select encrypted_password like '$2%' from auth.users where id = '00000000-0000-0000-0000-0000000000cf'),
  true, 'it is stored as a bcrypt hash');
select tests.eq((select count(*) from audit_log where table_name = 'staff_accounts' and changes ? 'password'
  and record_id = '00000000-0000-0000-0000-0000000000cf'), 1::bigint, 'the change is in the audit log');
select tests.eq((select count(*) from audit_log where changes::text like '%new-secret%'), 0::bigint,
  'the password itself is never logged');

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.throws($$select set_staff_password('00000000-0000-0000-0000-0000000000ad', 'new-secret-123')$$,
  'Only the super user', 'an admin cannot set passwords');
reset role;

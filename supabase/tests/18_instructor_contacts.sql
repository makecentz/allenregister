-- Instructor contacts and roster recipients are staff only.
insert into public.instructors (id, status, slug, full_name)
values ('00000000-0000-0000-0000-0000000000f1', 'published', 'test-instructor', 'Test Instructor');
insert into public.instructor_contacts (instructor_id, email)
values ('00000000-0000-0000-0000-0000000000f1', 'instructor@example.test');

select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
select tests.eq((select count(*)::int from roster_email_recipients() where kind = 'instructor'), 1, 'instructors can receive rosters');
select tests.eq((select count(*)::int from roster_email_recipients() where kind = 'staff'), 2, 'admins can receive rosters');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq((select count(*)::int from public.instructor_contacts), 0, 'families cannot see instructor contacts');
select tests.throws($$select * from roster_email_recipients()$$, 'permission', 'families cannot list roster recipients');
reset role;

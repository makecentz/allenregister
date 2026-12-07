select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
insert into public.staff_tasks (title, due_on, responsible, accountable)
values ('Prepare demo', '2026-12-15', '00000000-0000-0000-0000-0000000000cf', '00000000-0000-0000-0000-0000000000ad'),
       ('Unassigned to clerk', '2026-12-16', '00000000-0000-0000-0000-0000000000ad', '00000000-0000-0000-0000-0000000000ad');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq((select count(*) from public.staff_task_assignees()), 2::bigint, 'staff can see assignment names');
update public.staff_tasks set status='done' where title='Prepare demo';
update public.staff_tasks set status='done' where title='Unassigned to clerk';
select tests.eq((select status from public.staff_tasks where title='Prepare demo'), 'done', 'responsible staff can complete a task');
select tests.eq((select status from public.staff_tasks where title='Unassigned to clerk'), 'todo', 'unassigned staff cannot edit another task');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq((select count(*) from public.staff_tasks), 0::bigint, 'customers cannot see staff tasks');
select tests.eq((select count(*) from public.staff_task_assignees()), 0::bigint, 'customers cannot see assignment names');
select tests.throws($$insert into public.staff_tasks (title,due_on,responsible,accountable)
  values ('Unauthorized','2026-12-15','00000000-0000-0000-0000-0000000000cf','00000000-0000-0000-0000-0000000000ad')$$,
  'row-level security', 'customers cannot create staff tasks');
reset role;

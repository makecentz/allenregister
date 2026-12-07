-- The standalone database has no Storage service. Exercise the actual
-- migration policies against the columns they use on the Storage tables.
create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean not null,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant select, insert on storage.objects to anon, authenticated;

\ir ../migrations/20261207213151_staff_task_attachments.sql

select tests.eq((select public from storage.buckets where id='staff-task-attachments'), false, 'task file bucket is private');
insert into public.staff_tasks (id,title,due_on,responsible,accountable)
values ('10000000-0000-0000-0000-000000000001','Task with PDF','2026-12-07',
  '00000000-0000-0000-0000-0000000000ad','00000000-0000-0000-0000-0000000000ad');

select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
insert into storage.objects values ('staff-task-attachments','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001--agenda.pdf');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.eq((select count(*) from storage.objects), 1::bigint, 'staff can read files on the task board');
select tests.throws($$insert into storage.objects values ('staff-task-attachments','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000002--photo.png')$$,
  'row-level security', 'staff without edit access cannot upload to another task');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.eq((select count(*) from storage.objects), 0::bigint, 'customers cannot read task files');
reset role;

-- 1. Removes the camp demo data for good: the fake families, campers, camp
--    registrations and instructors, plus the functions and table behind it.
-- 2. Supabase refuses a DELETE without a WHERE clause when it comes from the
--    website, even inside a function. That broke "Delete demo data", and the
--    same line sits in box office sales and Mailer campaign sending. Both get
--    a WHERE clause; nothing else about them changes.

-- Only records the demo loader wrote down are touched. Deleting an account
-- also removes its profile, campers, camper details and waivers.
delete from public.registrations
where account_id in (select record_id from public.demo_records where table_name = 'auth.users');
delete from public.mailer_contacts where email like '%.demo@example.com';
delete from auth.users
where id in (select record_id from public.demo_records where table_name = 'auth.users');
delete from public.instructors
where id in (select record_id from public.demo_records where table_name = 'instructors');

drop function public.load_demo_data();
drop function public.delete_demo_data();
drop table public.demo_records;

do $$
declare
  patch text[];
  fn oid;
  definition text;
begin
  foreach patch slice 1 in array array[
    ['create_box_office_order', 'box_office_tmp'],
    ['mailer_queue_campaign', 'mailer_queue_tmp']
  ] loop
    select p.oid into strict fn from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = patch[1];
    definition := pg_get_functiondef(fn);
    if position('delete from ' || patch[2] || ';' in definition) = 0 then
      raise exception 'Function % has changed; update this migration', patch[1];
    end if;
    execute replace(definition, 'delete from ' || patch[2] || ';', 'delete from ' || patch[2] || ' where true;');
  end loop;
end;
$$;

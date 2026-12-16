-- 1. Instructor contact details (email, phone), kept apart from the public
--    instructor profile so they are visible to staff only.
-- 2. roster_email_recipients(): the instructors and staff a camp roster can be
--    emailed to.
-- 3. Demo data: load_demo_data() adds fake parents, campers and paid camp
--    weeks; delete_demo_data() removes everything it added. Super user only.

create table public.instructor_contacts (
  instructor_id uuid primary key references public.instructors(id) on delete cascade,
  email text check (email is null or (char_length(email) <= 320 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  phone text check (char_length(coalesce(phone, '')) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.instructor_contacts enable row level security;
revoke all on table public.instructor_contacts from anon, authenticated;
grant select, insert, update, delete on table public.instructor_contacts to authenticated;

create policy "Staff can view instructor contacts"
on public.instructor_contacts for select to authenticated
using (public.is_allens_lane_staff());
create policy "Permitted staff can add instructor contacts"
on public.instructor_contacts for insert to authenticated
with check (public.has_staff_permission('catalog'));
create policy "Permitted staff can change instructor contacts"
on public.instructor_contacts for update to authenticated
using (public.has_staff_permission('catalog'))
with check (public.has_staff_permission('catalog'));
create policy "Permitted staff can delete instructor contacts"
on public.instructor_contacts for delete to authenticated
using (public.has_staff_permission('catalog'));

create trigger audit_instructor_contacts
after insert or update or delete on public.instructor_contacts
for each row execute function public.write_audit_log();

-- Who a roster can be emailed to: instructors with an email on file, and
-- every admin account.
create or replace function public.roster_email_recipients()
returns table (kind text, name text, email text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
    or not (public.has_staff_permission('catalog') or public.has_staff_permission('attendance')) then
    raise exception 'The Catalog or Attendance permission is required.';
  end if;
  return query
  select 'instructor'::text, i.full_name, lower(c.email)
  from public.instructors i
  join public.instructor_contacts c on c.instructor_id = i.id
  where c.email is not null and i.status <> 'archived'
  union
  select 'staff'::text, coalesce(nullif(p.full_name, ''), u.email::text), lower(u.email::text)
  from public.staff_roles r
  join auth.users u on u.id = r.user_id
  left join public.profiles p on p.id = r.user_id
  where u.email is not null
  order by 1, 2;
end;
$$;
revoke all on function public.roster_email_recipients() from public, anon;
grant execute on function public.roster_email_recipients() to authenticated;

-- Every record the demo loader creates, so it can all be removed again.
create table public.demo_records (
  table_name text not null check (table_name in ('auth.users', 'instructors')),
  record_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (table_name, record_id)
);
alter table public.demo_records enable row level security;
revoke all on table public.demo_records from anon, authenticated;
grant select on table public.demo_records to authenticated;
create policy "Staff can see which records are demo data"
on public.demo_records for select to authenticated
using (public.is_allens_lane_staff());

create or replace function public.delete_demo_data()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  if auth.uid() is null or not public.is_allens_lane_super_admin() then
    raise exception 'Only the super user can delete demo data.';
  end if;
  select count(*) into removed from public.demo_records;
  -- Deleting the fake accounts also removes their profiles, campers, camper
  -- details, waivers and registrations (all cascade from the account).
  delete from public.registrations
  where account_id in (select record_id from public.demo_records where table_name = 'auth.users');
  delete from auth.users
  where id in (select record_id from public.demo_records where table_name = 'auth.users');
  delete from public.instructors
  where id in (select record_id from public.demo_records where table_name = 'instructors');
  delete from public.mailer_contacts where email like '%.demo@example.com';
  delete from public.demo_records;
  return removed;
end;
$$;
revoke all on function public.delete_demo_data() from public, anon;
grant execute on function public.delete_demo_data() to authenticated;

create or replace function public.load_demo_data()
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  season_id uuid;
  week_ids uuid[];
  week_count integer;
  family record;
  user_id uuid;
  child_id uuid;
  week_number integer;
  week_row public.catalog_items%rowtype;
  aftercare_cents integer;
  added integer := 0;
  minutes_ago integer := 0;
begin
  if auth.uid() is null or not public.is_allens_lane_super_admin() then
    raise exception 'Only the super user can load demo data.';
  end if;
  if exists (select 1 from public.demo_records) then
    raise exception 'Demo data is already loaded. Delete it first to load it again.';
  end if;

  -- Use the newest published camp year that has weeks.
  select s.id into season_id
  from public.camp_seasons s
  where s.status = 'published'
    and exists (select 1 from public.catalog_items c
                where c.camp_season_id = s.id and c.item_type = 'camp' and c.status <> 'archived')
  order by s.year desc
  limit 1;
  if season_id is null then
    raise exception 'Add a published camp year with camp weeks before loading demo data.';
  end if;
  select array_agg(id order by starts_on nulls last, title) into week_ids
  from public.catalog_items
  where camp_season_id = season_id and item_type = 'camp' and status <> 'archived';
  week_count := coalesce(array_length(week_ids, 1), 0);

  -- Two demo instructors with contact details.
  with created as (
    insert into public.instructors (status, slug, full_name, short_bio, specialties, sort_order)
    values
      ('draft', 'demo-instructor-jordan-blake', 'Jordan Blake (Demo)', 'Demo camp instructor.', '{Painting,Summer camp}', 900),
      ('draft', 'demo-instructor-priya-shah', 'Priya Shah (Demo)', 'Demo camp instructor.', '{Ceramics,Summer camp}', 901)
    returning id, slug
  ), contacts as (
    insert into public.instructor_contacts (instructor_id, email, phone)
    select id,
      case slug when 'demo-instructor-jordan-blake' then 'jordan.blake.demo@example.com' else 'priya.shah.demo@example.com' end,
      case slug when 'demo-instructor-jordan-blake' then '(215) 555-0141' else '(215) 555-0142' end
    from created
    returning instructor_id
  )
  insert into public.demo_records (table_name, record_id)
  select 'instructors', instructor_id from contacts;

  -- One family per age group. weeks: which camp weeks (by number) they booked;
  -- aftercare: which of those weeks include aftercare.
  for family in
    select * from (values
      ('Maya', 'Thompson', 'maya.thompson.demo@example.com', '(215) 555-0101',
       'Leo', 'Thompson', date '2021-03-12', 'Male', 'Kindergarten', '5-6',
       'Peanuts', 'Derek Thompson', 'Father', '(215) 555-0102', 'Derek Thompson (father), Grandma Ruth Thompson',
       false, 'Dr. Alice Moreno', '(215) 555-0103', 'Sam Rivera', 'Shy at drop-off; warms up quickly.',
       array[1, 2, 3], array[1], true),
      ('Carlos', 'Rivera', 'carlos.rivera.demo@example.com', '(267) 555-0111',
       'Ava', 'Rivera', date '2019-05-20', 'Female', '2nd grade', '7-8',
       'N/A', 'Elena Rivera', 'Mother', '(267) 555-0112', 'Elena Rivera (mother)',
       true, 'Dr. Kevin Hart', '(267) 555-0113', 'Leo Thompson', 'N/A',
       array[2, 4, 6], array[2, 4, 6], true),
      ('Priya', 'Patel', 'priya.patel.demo@example.com', '(215) 555-0121',
       'Noah', 'Patel', date '2017-08-02', 'Male', '3rd grade', '9-10',
       'Bee stings', 'Raj Patel', 'Father', '(215) 555-0122', 'Raj Patel (father), Anita Shah (aunt)',
       false, 'Dr. Lisa Chen', '(215) 555-0123', 'N/A', 'Needs reminders to drink water.',
       array[1, 2, 3, 4, 5], array[3, 4, 5], false),
      ('Grace', 'Chen', 'grace.chen.demo@example.com', '(267) 555-0131',
       'Zoe', 'Chen', date '2015-01-30', 'Female', '6th grade', '11-12',
       'N/A', 'Michael Chen', 'Father', '(267) 555-0132', 'Michael Chen (father)',
       false, 'Dr. Omar Haddad', '(267) 555-0133', 'Ava Rivera', 'N/A',
       array[5, 7, 8], array[]::integer[], true)
    ) as f(parent_first, parent_last, email, phone,
           child_first, child_last, birth_date, gender, grade, age_group,
           allergies, emergency_name, emergency_relationship, emergency_phone, pickups,
           medicated, physician, physician_phone, friends, behavior,
           weeks, aftercare_weeks, photos)
  loop
    user_id := gen_random_uuid();
    insert into auth.users (id, email, encrypted_password, raw_user_meta_data, created_at, updated_at)
    values (user_id, family.email, extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')),
      jsonb_build_object('full_name', family.parent_first || ' ' || family.parent_last, 'demo', true),
      now(), now());
    -- Fill the extra columns real Supabase Auth expects, where they exist.
    if exists (select 1 from information_schema.columns
               where table_schema = 'auth' and table_name = 'users' and column_name = 'instance_id') then
      execute $sql$
        update auth.users
        set instance_id = '00000000-0000-0000-0000-000000000000',
            aud = 'authenticated',
            role = 'authenticated',
            email_confirmed_at = now(),
            raw_app_meta_data = '{"provider":"email","providers":["email"]}'::jsonb,
            confirmation_token = '',
            recovery_token = '',
            email_change = '',
            email_change_token_new = ''
        where id = $1
      $sql$ using user_id;
    end if;
    insert into public.demo_records (table_name, record_id) values ('auth.users', user_id);
    insert into public.profiles (id, full_name) values (user_id, family.parent_first || ' ' || family.parent_last)
    on conflict (id) do update set full_name = excluded.full_name;

    insert into public.participants (account_id, first_name, last_name, birth_date)
    values (user_id, family.child_first, family.child_last, family.birth_date)
    returning id into child_id;

    insert into public.camper_profiles (
      participant_id, account_id, age_group, gender, completed_school_year, grade_completed, potty_trained,
      allergies, requires_medication, medication_name, medication_dosage, medication_frequency,
      medication_instructions, physician_name, physician_phone, medical_notes,
      guardian_name, guardian_phone, guardian_email, emergency_name, emergency_relationship, emergency_phone,
      authorized_pickups, friend_requests, behavioral_notes, photo_permission)
    values (
      child_id, user_id, family.age_group, family.gender, true, family.grade, true,
      family.allergies, family.medicated,
      case when family.medicated then 'Cetirizine (Zyrtec)' end,
      case when family.medicated then '5 mg' end,
      case when family.medicated then 'Once daily' end,
      case when family.medicated then 'Given at home each morning; no dose needed at camp.' end,
      family.physician, family.physician_phone, 'N/A',
      family.parent_first || ' ' || family.parent_last, family.phone, family.email,
      family.emergency_name, family.emergency_relationship, family.emergency_phone,
      family.pickups, family.friends, family.behavior, family.photos);

    foreach week_number in array family.weeks loop
      continue when week_number > week_count;
      select * into week_row from public.catalog_items where id = week_ids[week_number];
      aftercare_cents := case when week_number = any(family.aftercare_weeks)
        then greatest(coalesce((week_row.metadata->>'aftercare_price_cents')::integer, 0), 0) else 0 end;
      minutes_ago := minutes_ago + 17;
      insert into public.legal_consents (account_id, participant_id, catalog_item_id, document, version)
      values (user_id, child_id, week_row.id, 'camp_waiver', '2026-11-25')
      on conflict do nothing;
      insert into public.registrations
        (account_id, catalog_item_id, participant_id, status, price_cents, aftercare, created_at, updated_at)
      values (user_id, week_row.id, child_id, 'confirmed', week_row.price_cents + aftercare_cents,
        aftercare_cents > 0, now() - make_interval(mins => minutes_ago), now() - make_interval(mins => minutes_ago));
      added := added + 1;
    end loop;
  end loop;
  return added;
end;
$$;
revoke all on function public.load_demo_data() from public, anon;
grant execute on function public.load_demo_data() to authenticated;

-- Staff can fill in and correct a camper's registration form answers from the
-- customer's page, and families get their own phone number prefilled.
-- Safe to run again.

-- Staff may know only some answers. Families still have to answer everything:
-- the camp form checks that before it saves.
alter table public.camper_profiles
  alter column guardian_name drop not null,
  alter column guardian_phone drop not null,
  alter column emergency_name drop not null,
  alter column emergency_phone drop not null,
  alter column photo_permission drop not null;

-- Changes staff make to a household member are logged. Families' own are not.
drop trigger if exists audit_participants on public.participants;
create trigger audit_participants after update on public.participants
  for each row when (auth.uid() is not null) execute function public.write_audit_log();

-- p_details uses camper_profiles column names. Missing or null means not answered.
create or replace function public.save_camper_details(
  p_participant_id uuid, p_first_name text, p_last_name text, p_birth_date date, p_details jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  account uuid;
  d public.camper_profiles%rowtype;
begin
  if auth.uid() is null or not public.has_staff_permission('customers') then
    raise exception 'You do not have permission to change camper details.';
  end if;
  if coalesce(trim(p_first_name), '') = '' or coalesce(trim(p_last_name), '') = '' then
    raise exception 'Enter the camper''s first and last name.';
  end if;
  update public.participants
  set first_name = trim(p_first_name), last_name = trim(p_last_name), birth_date = p_birth_date
  where id = p_participant_id and not is_account_holder
  returning account_id into account;
  if account is null then raise exception 'Camper was not found.'; end if;

  d := jsonb_populate_record(null::public.camper_profiles, p_details);
  insert into public.camper_profiles as c (
    participant_id, account_id, age_group, gender, completed_school_year, grade_completed, potty_trained,
    allergies, requires_medication, medication_name, medication_dosage, medication_frequency, medication_instructions,
    physician_name, physician_phone, medical_notes, guardian_name, guardian_phone, guardian_email,
    emergency_name, emergency_relationship, emergency_phone, authorized_pickups, friend_requests, behavioral_notes,
    photo_permission)
  values (
    p_participant_id, account, d.age_group, d.gender, d.completed_school_year, d.grade_completed, d.potty_trained,
    d.allergies, d.requires_medication, d.medication_name, d.medication_dosage, d.medication_frequency, d.medication_instructions,
    d.physician_name, d.physician_phone, d.medical_notes, d.guardian_name, d.guardian_phone, d.guardian_email,
    d.emergency_name, d.emergency_relationship, d.emergency_phone, d.authorized_pickups, d.friend_requests, d.behavioral_notes,
    d.photo_permission)
  on conflict (participant_id) do update set
    age_group = excluded.age_group, gender = excluded.gender, completed_school_year = excluded.completed_school_year,
    grade_completed = excluded.grade_completed, potty_trained = excluded.potty_trained, allergies = excluded.allergies,
    requires_medication = excluded.requires_medication, medication_name = excluded.medication_name,
    medication_dosage = excluded.medication_dosage, medication_frequency = excluded.medication_frequency,
    medication_instructions = excluded.medication_instructions, physician_name = excluded.physician_name,
    physician_phone = excluded.physician_phone, medical_notes = excluded.medical_notes,
    guardian_name = excluded.guardian_name, guardian_phone = excluded.guardian_phone, guardian_email = excluded.guardian_email,
    emergency_name = excluded.emergency_name, emergency_relationship = excluded.emergency_relationship,
    emergency_phone = excluded.emergency_phone, authorized_pickups = excluded.authorized_pickups,
    friend_requests = excluded.friend_requests, behavioral_notes = excluded.behavioral_notes,
    photo_permission = excluded.photo_permission, updated_at = now();
end;
$$;
revoke all on function public.save_camper_details(uuid, text, text, date, jsonb) from public, anon;
grant execute on function public.save_camper_details(uuid, text, text, date, jsonb) to authenticated;

-- customer_details is staff only. This gives the signed-in person their own
-- phone number and nothing else.
create or replace function public.my_phone_number()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select nullif(trim(phone), '') from public.customer_details where id = auth.uid();
$$;
revoke all on function public.my_phone_number() from public, anon;
grant execute on function public.my_phone_number() to authenticated;

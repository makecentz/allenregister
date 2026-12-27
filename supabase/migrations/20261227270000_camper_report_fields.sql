-- Every camp form answer in the report builder's children table. Photo waiver
-- is yes only when the family or staff said yes; anything else is no.
-- Needs 20261227250000_customer_report_views.sql first. Safe to run again.
drop view if exists public.report_children;

create view public.report_children as
select k.first_name, k.last_name, k.birth_date,
  extract(year from age((now() at time zone 'America/New_York')::date, k.birth_date))::integer as age,
  coalesce(a.gender, k.gender) as gender, a.participant_id is not null as has_camp_form,
  a.age_group as camp_age_group, a.grade_completed, a.completed_school_year, a.potty_trained,
  a.allergies, a.requires_medication as needs_medication, a.medication_name, a.medication_dosage, a.medication_frequency,
  a.medication_instructions, a.medications as medications_earlier_form,
  a.physician_name as doctor_name, a.physician_phone as doctor_phone, a.medical_notes as medical_conditions,
  a.guardian_name, a.guardian_phone, a.guardian_email,
  a.emergency_name as emergency_contact_name, a.emergency_phone as emergency_contact_phone,
  a.emergency_relationship as emergency_contact_relationship, a.authorized_pickups as authorized_pickup_list,
  coalesce(a.photo_permission, false) as photo_waiver,
  a.friend_requests, a.behavioral_notes,
  exists (select 1 from public.camper_documents f where f.participant_id = k.id and f.kind = 'immunization_record') as immunization_record_uploaded,
  exists (select 1 from public.camper_documents f where f.participant_id = k.id and f.kind = 'health_form') as health_form_uploaded,
  exists (select 1 from public.camper_documents f where f.participant_id = k.id and f.kind = 'proof_of_age') as proof_of_age_uploaded,
  a.updated_at as camp_form_updated_at,
  coalesce(h.classes, 0) as classes_taken, coalesce(h.camps, 0) as camp_weeks_taken, h.last_on as last_enrolled_on,
  c.name as parent_name, c.email as parent_email, c.phone as parent_phone,
  c.street, c.city, c.state, c.zip, c.emergency_contact, c.member, c.do_not_contact,
  exists (select 1 from public.imported_participants i where i.participant_id = k.id) as from_old_system,
  k.id as participant_id, k.account_id
from public.participants k
join public.report_customers c on c.account_id = k.account_id
left join public.camper_profiles a on a.participant_id = k.id
left join (
  select participant_id, count(*) filter (where kind = 'class') as classes, count(*) filter (where kind = 'camp') as camps,
    max(starts_on) as last_on
  from public.report_class_history where status in ('completed', 'enrolled') group by participant_id
) h on h.participant_id = k.id
where not k.is_account_holder;

revoke all on public.report_children from public, anon, authenticated, service_role;

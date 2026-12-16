-- Camp registration fields from the "Summer Camp Registration: Required CRM
-- Fields" sheet: eligibility answers (gender, school year completed, grade,
-- potty trained), the primary guardian's email, structured medication
-- details, the camper's doctor, friend requests and behavioral notes, plus
-- uploaded enrollment documents (immunization record, health form, proof of
-- age). The new answers are required by the registration form; the columns
-- stay nullable so camper forms saved before this change remain valid.

alter table public.camper_profiles
  add column gender text,
  add column completed_school_year boolean,
  add column grade_completed text,
  add column potty_trained boolean,
  add column guardian_email text,
  add column requires_medication boolean,
  add column medication_name text,
  add column medication_dosage text,
  add column medication_frequency text,
  add column medication_instructions text,
  add column physician_name text,
  add column physician_phone text,
  add column friend_requests text,
  add column behavioral_notes text,
  add constraint camper_profiles_new_field_lengths check (
    char_length(coalesce(gender, '')) <= 40
    and char_length(coalesce(grade_completed, '')) <= 40
    and char_length(coalesce(guardian_email, '')) <= 254
    and char_length(coalesce(medication_name, '')) <= 200
    and char_length(coalesce(medication_dosage, '')) <= 200
    and char_length(coalesce(medication_frequency, '')) <= 200
    and char_length(coalesce(medication_instructions, '')) <= 2000
    and char_length(coalesce(physician_name, '')) <= 200
    and char_length(coalesce(physician_phone, '')) <= 40
    and char_length(coalesce(friend_requests, '')) <= 500
    and char_length(coalesce(behavioral_notes, '')) <= 2000
  );

-- Enrollment documents a family uploaded for a camper. The file itself is in
-- the private camper-documents storage bucket under <account id>/.
create table public.camper_documents (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('immunization_record', 'health_form', 'proof_of_age')),
  storage_path text not null unique check (
    char_length(storage_path) <= 200 and split_part(storage_path, '/', 1) = account_id::text
  ),
  created_at timestamptz not null default now()
);

create index camper_documents_participant_idx on public.camper_documents (participant_id, kind);

alter table public.camper_documents enable row level security;
revoke all on table public.camper_documents from anon, authenticated;
grant select, insert, delete on table public.camper_documents to authenticated;

create policy "Families and staff can view camper documents"
on public.camper_documents for select to authenticated
using ((select auth.uid()) = account_id or public.is_allens_lane_staff());

create policy "Families can add documents for their own children"
on public.camper_documents for insert to authenticated
with check (
  (select auth.uid()) = account_id
  and exists (
    select 1 from public.participants
    where participants.id = camper_documents.participant_id
      and participants.account_id = (select auth.uid())
  )
);

create policy "Families can remove their own camper documents"
on public.camper_documents for delete to authenticated
using ((select auth.uid()) = account_id);

create trigger audit_camper_documents
after insert or update or delete on public.camper_documents
for each row execute function public.write_audit_log();

-- Storage is provided by Supabase and is absent in the standalone Postgres tests.
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('camper-documents', 'camper-documents', false, 10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
  on conflict (id) do update set public = false,
    file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  create policy "Families upload camper documents to their own folder"
    on storage.objects for insert to authenticated
    with check (
      bucket_id = 'camper-documents'
      and split_part(name, '/', 1) = (select auth.uid())::text
      and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}--[^/]+$'
    );

  create policy "Families and staff can read camper documents"
    on storage.objects for select to authenticated
    using (
      bucket_id = 'camper-documents'
      and (split_part(name, '/', 1) = (select auth.uid())::text
        or (select public.is_allens_lane_staff()))
    );
end
$$;

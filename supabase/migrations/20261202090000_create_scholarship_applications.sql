-- Scholarship applications from the public scholarship page, and awards paid
-- as household account credit.
--
-- Families apply at /scholarships with the same questions as the old Google
-- Form (students, parent/guardian, household size and income, partial or full
-- scholarship, art interest statement). Each student is saved as a household
-- member on the family's account straight away, and the application stays
-- 'submitted' until staff with the Scholarships permission review it.
--
-- Approving an application now gives the family a dollar amount of account
-- credit (award_type 'credit'), which they can spend at checkout. Older awards
-- that take a percentage off tuition (award_type 'percent') keep working as
-- before. Credit awards have no award_percent and no valid_until, so the
-- percentage discount at checkout never picks them up.
--
-- Safe to run again if an earlier run stopped part way.
--
-- Run after 20261201230000_event_flyers_and_ticket_resend.sql (and the
-- staff permissions migration, 20261201180000).

alter table public.scholarships
  add column if not exists contact_email text
    check (contact_email is null or char_length(contact_email) <= 320),
  add column if not exists guardian_names text
    check (guardian_names is null or char_length(guardian_names) between 2 and 200),
  add column if not exists guardian_phone text
    check (guardian_phone is null or char_length(guardian_phone) between 7 and 40),
  add column if not exists annual_income_cents bigint
    check (annual_income_cents is null or annual_income_cents between 0 and 100000000000),
  add column if not exists proof_of_income text
    check (proof_of_income is null or proof_of_income in ('mail', 'drop_off')),
  add column if not exists circumstances text
    check (circumstances is null or char_length(circumstances) <= 2000),
  add column if not exists additional_notes text
    check (additional_notes is null or char_length(additional_notes) <= 2000),
  -- Snapshot of the students on the application, each
  -- {participant_id, first_name, last_name, birth_date}, so the application
  -- still reads correctly if the family later edits a household member.
  add column if not exists students jsonb not null default '[]'::jsonb
    check (jsonb_typeof(students) = 'array' and jsonb_array_length(students) <= 8),
  add column if not exists award_type text
    check (award_type is null or award_type in ('percent', 'credit')),
  -- The time frame the award is for (for example the summer camp season).
  add column if not exists period_start date,
  add column if not exists period_end date;

alter table public.scholarships
  drop constraint if exists scholarships_period_check;
alter table public.scholarships
  add constraint scholarships_period_check
  check (period_start is null or period_end is null or period_end >= period_start);

update public.scholarships set award_type = 'percent'
where status = 'approved' and award_type is null;

-- Replace the "approved needs a percent, budget and end date" check with one
-- that also allows credit awards.
do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select conname from pg_constraint
    where conrelid = 'public.scholarships'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%award_percent IS NOT NULL%'
  loop
    execute format('alter table public.scholarships drop constraint %I', constraint_name);
  end loop;
end;
$$;

alter table public.scholarships
  drop constraint if exists scholarships_award_check;
alter table public.scholarships
  add constraint scholarships_award_check
  check (
    status <> 'approved'
    or (award_type = 'percent' and award_percent is not null
        and award_budget_cents is not null and valid_until is not null)
    or (award_type = 'credit' and award_budget_cents is not null
        and award_percent is null and valid_until is null)
  );

create index if not exists scholarships_reviewed_idx
  on public.scholarships (status, reviewed_at);

-- Families can only submit a plain application (no award fields).
drop policy if exists "Customers can apply for a scholarship" on public.scholarships;
create policy "Customers can apply for a scholarship"
on public.scholarships for insert to authenticated
with check (
  (select auth.uid()) = account_id
  and status = 'submitted'
  and award_percent is null
  and award_budget_cents is null
  and award_type is null
  and valid_until is null
  and period_start is null
  and period_end is null
  and used_cents = 0
  and reviewed_by is null
  and reviewed_at is null
  and (
    participant_id is null
    or exists (
      select 1 from public.participants
      where participants.id = scholarships.participant_id
        and participants.account_id = (select auth.uid())
    )
  )
);

-- ---------------------------------------------------------------------------
-- Scholarship credit on the account credit ledger
-- ---------------------------------------------------------------------------
alter table public.account_credit_entries
  add column if not exists scholarship_id uuid references public.scholarships(id) on delete restrict;

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select conname from pg_constraint
    where conrelid = 'public.account_credit_entries'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%kind%unused_class%'
  loop
    execute format('alter table public.account_credit_entries drop constraint %I', constraint_name);
  end loop;
end;
$$;

alter table public.account_credit_entries
  drop constraint if exists account_credit_entries_kind_check;
alter table public.account_credit_entries
  add constraint account_credit_entries_kind_check
  check (kind in ('unused_class', 'staff_adjustment', 'checkout', 'scholarship'));
alter table public.account_credit_entries
  drop constraint if exists account_credit_entries_scholarship_check;
alter table public.account_credit_entries
  add constraint account_credit_entries_scholarship_check
  check ((kind = 'scholarship') = (scholarship_id is not null));

-- One award credit per scholarship.
create unique index if not exists account_credit_scholarship_idx
  on public.account_credit_entries (scholarship_id) where kind = 'scholarship';

-- Staff with the Scholarships permission approve an application: the award
-- is recorded on the application and the amount is added to the family's
-- account credit, in one step. Returns the credit entry id.
create or replace function public.approve_scholarship_credit(
  p_scholarship_id uuid,
  p_amount_cents integer,
  p_period_start date default null,
  p_period_end date default null,
  p_staff_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  application scholarships%rowtype;
  entry_id uuid;
  program text;
begin
  if auth.uid() is null or not public.staff_has_permission(auth.uid(), 'scholarships') then
    raise exception 'Only staff with the Scholarships permission can approve scholarships.';
  end if;
  if p_amount_cents is null or p_amount_cents < 1 or p_amount_cents > 1000000 then
    raise exception 'Enter an award between $0.01 and $10,000.';
  end if;
  if p_period_start is not null and p_period_end is not null and p_period_end < p_period_start then
    raise exception 'The award period must end after it starts.';
  end if;
  select * into application from scholarships where id = p_scholarship_id for update;
  if not found then
    raise exception 'That application was not found.';
  end if;
  if application.status <> 'submitted' then
    raise exception 'Only an application waiting for review can be approved.';
  end if;

  perform pg_advisory_xact_lock(hashtext('account_credit:' || application.account_id::text));
  program := nullif(trim(coalesce(application.program_interest, '')), '');
  insert into account_credit_entries (account_id, amount_cents, kind, note, scholarship_id, created_by)
  values (
    application.account_id,
    p_amount_cents,
    'scholarship',
    left('Scholarship award' || coalesce(' for ' || program, ''), 500),
    application.id,
    auth.uid()
  )
  returning id into entry_id;

  update scholarships set
    status = 'approved',
    award_type = 'credit',
    award_percent = null,
    award_budget_cents = p_amount_cents,
    valid_until = null,
    period_start = p_period_start,
    period_end = p_period_end,
    staff_note = nullif(left(trim(coalesce(p_staff_note, '')), 1000), ''),
    reviewed_by = auth.uid(),
    reviewed_at = now(),
    updated_at = now()
  where id = application.id;
  return entry_id;
end;
$$;
revoke all on function public.approve_scholarship_credit(uuid, integer, date, date, text) from public, anon;
grant execute on function public.approve_scholarship_credit(uuid, integer, date, date, text) to authenticated;

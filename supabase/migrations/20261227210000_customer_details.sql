-- Fuller customer profiles, for every account, not only imported ones.
--
-- customer_details: contact and personal fields staff can see and edit.
-- participants.gender: known for many children in the old system.
-- imported_accounts: lifetime totals and membership from the old system.
-- customer_totals(): the counts on the dashboard and the Customers page.
-- import_old_customer_details(jsonb): fills all of this for the accounts that
--   import_old_families() created. Blank fields only; staff edits always win.

create table public.customer_details (
  id uuid primary key references auth.users(id) on delete cascade,
  salutation text check (char_length(salutation) <= 40),
  gender text check (char_length(gender) <= 40),
  birth_date date,
  phone text check (char_length(phone) <= 40),
  other_phone text check (char_length(other_phone) <= 60),
  other_email text check (char_length(other_email) <= 254),
  street text check (char_length(street) <= 250),
  city text check (char_length(city) <= 100),
  state text check (char_length(state) <= 50),
  zip text check (char_length(zip) <= 25),
  emergency_contact text check (char_length(emergency_contact) <= 1100),
  other_adults text check (char_length(other_adults) <= 1000),
  company text check (char_length(company) <= 200),
  job_title text check (char_length(job_title) <= 100),
  do_not_contact boolean not null default false,
  customer_since date,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.customer_details enable row level security;
revoke all on public.customer_details from anon, authenticated;
grant select, insert, update on public.customer_details to authenticated;
create policy "Permitted staff can view customer details"
on public.customer_details for select to authenticated
using ((select public.has_staff_permission('customers')));
create policy "Permitted staff can add customer details"
on public.customer_details for insert to authenticated
with check ((select public.has_staff_permission('customers')));
create policy "Permitted staff can change customer details"
on public.customer_details for update to authenticated
using ((select public.has_staff_permission('customers')))
with check ((select public.has_staff_permission('customers')));

create or replace function public.stamp_customer_details()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  return new;
end;
$$;
create trigger stamp_customer_details before insert or update on public.customer_details
  for each row execute function public.stamp_customer_details();
-- Staff edits are logged. The bulk import, which has no signed-in user, is not.
create trigger audit_customer_details after insert or update on public.customer_details
  for each row when (auth.uid() is not null) execute function public.write_audit_log();

alter table public.participants
  add column gender text check (char_length(gender) <= 40);

alter table public.imported_accounts
  add column first_enrolled_on date,
  add column last_enrolled_on date,
  add column tuition_cents bigint,
  add column donation_count integer,
  add column donation_cents bigint,
  add column last_donation_on date,
  add column last_donation_cents bigint,
  add column balance_cents bigint,
  add column membership_level text check (char_length(membership_level) <= 100),
  add column membership_expires_on date;

-- Marks notes that came from the old system, so a second run skips them.
alter table public.account_notes add column old_note_key text unique;

create or replace function public.import_old_customer_details(p_details jsonb)
returns table (updated_accounts integer, not_found integer, notes_added integer)
language plpgsql
security definer
set search_path = public
as $$
begin
  create temporary table if not exists old_details_tmp (account_id uuid, item jsonb) on commit drop;
  delete from old_details_tmp where true;
  insert into old_details_tmp
  select a.account_id, e.value
  from jsonb_array_elements(p_details) e
  left join public.imported_accounts a on a.old_household_id = (e.value->>'household')::bigint;

  update public.customer_details d set
    salutation = coalesce(d.salutation, t.item->>'salutation'),
    gender = coalesce(d.gender, t.item->>'gender'),
    birth_date = coalesce(d.birth_date, (t.item->>'born')::date),
    other_phone = coalesce(d.other_phone, t.item->>'other_phone'),
    other_email = coalesce(d.other_email, t.item->>'other_email'),
    company = coalesce(d.company, t.item->>'company'),
    job_title = coalesce(d.job_title, t.item->>'job_title'),
    do_not_contact = d.do_not_contact or coalesce((t.item->>'do_not_contact')::boolean, false),
    customer_since = coalesce(d.customer_since, (t.item->>'since')::date)
  from old_details_tmp t where t.account_id = d.id and d.updated_by is null;

  update public.imported_accounts a set
    first_enrolled_on = (t.item->>'first_enrolled')::date,
    last_enrolled_on = (t.item->>'last_enrolled')::date,
    tuition_cents = (t.item->>'tuition')::bigint,
    donation_count = (t.item->>'donation_count')::integer,
    donation_cents = (t.item->>'donations')::bigint,
    last_donation_on = (t.item->>'last_donation_on')::date,
    last_donation_cents = (t.item->>'last_donation')::bigint,
    balance_cents = (t.item->>'balance')::bigint,
    membership_level = t.item->>'member_level',
    membership_expires_on = (t.item->>'member_expires')::date
  from old_details_tmp t where t.account_id = a.account_id;

  update public.participants p set gender = c->>'gender'
  from old_details_tmp t, jsonb_array_elements(coalesce(t.item->'children', '[]'::jsonb)) c, public.imported_participants i
  where i.old_person_id = (c->>'id')::bigint and p.id = i.participant_id and p.gender is null;

  insert into public.account_notes (account_id, kind, body, created_at, old_note_key)
  select t.account_id, 'note', n->>'body', (n->>'on')::timestamptz, n->>'key'
  from old_details_tmp t, jsonb_array_elements(coalesce(t.item->'notes', '[]'::jsonb)) n
  where t.account_id is not null
  on conflict (old_note_key) do nothing;
  get diagnostics notes_added = row_count;

  select count(account_id), count(*) - count(account_id) into updated_accounts, not_found from old_details_tmp;
  return next;
end;
$$;
revoke all on function public.import_old_customer_details(jsonb) from public, anon, authenticated, service_role;

-- Contact details the family import brings in become the customer's details:
-- now for everyone already imported, and by trigger for any later batch.
insert into public.customer_details (id, phone, street, city, state, zip, emergency_contact, other_adults)
select account_id, phone, street, city, state, zip, emergency_contact, other_adults
from public.imported_accounts
on conflict (id) do nothing;

create or replace function public.copy_imported_details()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.customer_details (id, phone, street, city, state, zip, emergency_contact, other_adults)
  values (new.account_id, new.phone, new.street, new.city, new.state, new.zip, new.emergency_contact, new.other_adults)
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.copy_imported_details() from public, anon, authenticated;
create trigger copy_imported_details after insert on public.imported_accounts
  for each row execute function public.copy_imported_details();

-- Undoing the import must not treat what the import itself wrote as activity.
do $$
declare
  definition text := pg_get_functiondef('public.undo_old_family_import()'::regprocedure);
  before text := $x$execute format('select exists (select 1 from %s where %I = $1)', link.rel, link.col)$x$;
  after text := $x$execute format('select exists (select 1 from %s where %I = $1 %s)', link.rel, link.col,
        case link.rel::text when 'account_notes' then 'and old_note_key is null'
          when 'customer_details' then 'and updated_by is not null' else '' end)$x$;
begin
  if position(before in definition) = 0 then raise exception 'undo_old_family_import has changed; update this migration'; end if;
  execute replace(definition, before, after);
end;
$$;

-- Counts for the dashboard and the Customers page. Staff accounts are left
-- out. Money is only returned to staff who can see reports.
create or replace function public.customer_totals()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if auth.uid() is null or not (public.has_staff_permission('customers') or public.has_staff_permission('reports')) then
    raise exception 'You do not have permission to see customer totals.';
  end if;
  with people as (
    select u.id, i.account_id is not null as imported, i.membership_expires_on, i.tuition_cents, i.donation_cents
    from auth.users u left join public.imported_accounts i on i.account_id = u.id
    where not exists (select 1 from public.staff_roles r where r.user_id = u.id)
  ), kids as (
    select c.account_id, c.birth_date from public.participants c join people on people.id = c.account_id
    where not c.is_account_holder
  )
  select jsonb_build_object(
    'accounts', (select count(*) from people),
    'imported', (select count(*) from people where imported),
    'with_children', (select count(distinct account_id) from kids),
    'children', (select count(*) from kids),
    'camp_age_children', (select count(*) from kids where extract(year from age(current_date, birth_date)) between 5 and 12),
    'members', (select count(*) from people p where p.membership_expires_on >= current_date
      or exists (select 1 from public.memberships m where m.account_id = p.id and m.status = 'active' and m.expires_at > now())),
    'past_camp', (select count(*) from public.imported_program_history where kind = 'camp'),
    'past_class', (select count(*) from public.imported_program_history where kind = 'class'),
    'past_tuition_cents', case when public.has_staff_permission('reports') then (select coalesce(sum(tuition_cents), 0) from people) end,
    'past_donation_cents', case when public.has_staff_permission('reports') then (select coalesce(sum(donation_cents), 0) from people) end
  ) into result;
  return result;
end;
$$;
revoke all on function public.customer_totals() from public, anon;
grant execute on function public.customer_totals() to authenticated;

-- Account search uses the editable details, including the second phone and email.
create or replace function public.find_customer_accounts(p_search text default '', p_account_id uuid default null)
returns table (
  account_id uuid,
  full_name text,
  email text,
  phone text,
  created_at timestamptz,
  is_staff boolean,
  flagged_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  term text := lower(trim(coalesce(p_search, '')));
  digits text := regexp_replace(term, '\D', '', 'g');
  -- Only treat the search as a phone number when it looks like one.
  phone_search boolean := term ~ '^[-+().\s\d]+$' and char_length(digits) >= 4;
begin
  if auth.uid() is null or not public.has_staff_permission('customers') then
    raise exception 'You do not have permission to look up customers.';
  end if;
  -- "1-215-..." and "215-..." are the same number.
  if char_length(digits) = 11 and digits like '1%' then
    digits := substr(digits, 2);
  end if;
  return query
  select
    u.id,
    coalesce(nullif(p.full_name, ''), nullif(u.raw_user_meta_data->>'full_name', ''), ''),
    u.email::text,
    coalesce(i.phone, contact.guardian_phone),
    u.created_at,
    exists (select 1 from public.staff_roles r where r.user_id = u.id),
    f.flagged_at
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.account_flags f on f.account_id = u.id and f.cleared_at is null
  left join public.customer_details i on i.id = u.id
  left join lateral (
    select c.guardian_phone from public.camper_profiles c
    where c.account_id = u.id order by c.updated_at desc limit 1
  ) contact on true
  where case
    when p_account_id is not null then u.id = p_account_id
    when term = '' then f.id is not null
    else
      strpos(lower(coalesce(p.full_name, '')), term) > 0
      or strpos(lower(coalesce(u.raw_user_meta_data->>'full_name', '')), term) > 0
      or strpos(lower(coalesce(u.email, '')), term) > 0
      or strpos(lower(coalesce(i.other_adults, '')), term) > 0
      or strpos(lower(coalesce(i.other_email, '')), term) > 0
      or (phone_search and strpos(regexp_replace(coalesce(i.phone, '') || ' ' || coalesce(i.other_phone, ''), '\D', '', 'g'), digits) > 0)
      or exists (
        select 1 from public.camper_profiles c
        where c.account_id = u.id and (
          strpos(lower(coalesce(c.guardian_name, '')), term) > 0
          or strpos(lower(coalesce(c.guardian_email, '')), term) > 0
          or (phone_search and strpos(regexp_replace(c.guardian_phone, '\D', '', 'g'), digits) > 0)
        )
      )
    end
  order by f.flagged_at desc nulls last, 2, u.email
  limit 200;
end;
$$;



-- Custom reports: customer details need the Customers permission too.
create or replace function public.report_table_permission(p_table text)
returns text
language sql
immutable
as $$
  select case
    when p_table in ('scholarships') then 'scholarships'
    when p_table in ('audit_log') then 'audit_log'
    when p_table in ('mailer_settings') then 'mailer_settings'
    when p_table in ('account_flags', 'account_notes', 'customer_details') then 'customers'
    when p_table like 'imported\_%' then 'customers'
    when p_table like 'staff\_roles' or p_table like 'staff\_permission%' then 'super_admin'
    else null
  end;
$$;


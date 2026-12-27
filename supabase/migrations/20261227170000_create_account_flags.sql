-- "Call the office" account flags.
--
-- Staff with the "customers" permission can flag a customer's account. While
-- the flag is on, that person sees only a "Please call the office" page when
-- signed in (src/lib/supabase/proxy.ts checks my_account_on_hold()). Staff can
-- read and add notes on any account, and take the flag off again.
--
-- Notes are never shown to the customer: the customer can only learn whether
-- their own account is flagged. Staff accounts cannot be flagged, so nobody
-- can be locked out of the staff portal.

-- ---------------------------------------------------------------------------
-- 1. Flags (one row each time an account is flagged) and notes (add only)
-- ---------------------------------------------------------------------------
create table public.account_flags (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  flagged_by uuid references auth.users(id) on delete set null,
  flagged_at timestamptz not null default now(),
  cleared_by uuid references auth.users(id) on delete set null,
  cleared_at timestamptz
);
create unique index account_flags_one_active on public.account_flags (account_id) where cleared_at is null;

create table public.account_notes (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'note' check (kind in ('note', 'flagged', 'unflagged')),
  body text not null default '' check (char_length(body) <= 4000),
  author_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (kind = 'unflagged' or body <> '')
);
create index account_notes_account on public.account_notes (account_id, created_at desc);

alter table public.account_flags enable row level security;
alter table public.account_notes enable row level security;
revoke all on public.account_flags, public.account_notes from anon, authenticated;
grant select on public.account_flags, public.account_notes to authenticated;

create policy "Staff with the customers permission can see flags"
on public.account_flags for select to authenticated
using (public.has_staff_permission('customers'));

create policy "Staff with the customers permission can read notes"
on public.account_notes for select to authenticated
using (public.has_staff_permission('customers'));

create trigger audit_account_flags after insert or update or delete on public.account_flags
  for each row execute function public.write_audit_log();

-- ---------------------------------------------------------------------------
-- 2. For the signed-in person: is my account flagged?
-- ---------------------------------------------------------------------------
create or replace function public.my_account_on_hold()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.account_flags where account_id = auth.uid() and cleared_at is null)
    and not exists (select 1 from public.staff_roles where user_id = auth.uid());
$$;
revoke all on function public.my_account_on_hold() from public, anon;
grant execute on function public.my_account_on_hold() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Staff tools
-- ---------------------------------------------------------------------------
create or replace function public.flag_account(p_account_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  note text := trim(coalesce(p_note, ''));
begin
  if auth.uid() is null or not public.has_staff_permission('customers') then
    raise exception 'You do not have permission to flag accounts.';
  end if;
  if not exists (select 1 from auth.users where id = p_account_id) then
    raise exception 'That account was not found.';
  end if;
  if exists (select 1 from public.staff_roles where user_id = p_account_id) then
    raise exception 'Staff accounts cannot be flagged.';
  end if;
  if note = '' then
    raise exception 'Add a note saying why the account is flagged.';
  end if;
  insert into public.account_flags (account_id, flagged_by) values (p_account_id, auth.uid())
  on conflict (account_id) where cleared_at is null do nothing;
  if not found then
    raise exception 'This account is already flagged.';
  end if;
  insert into public.account_notes (account_id, kind, body, author_id)
  values (p_account_id, 'flagged', note, auth.uid());
end;
$$;

create or replace function public.unflag_account(p_account_id uuid, p_note text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_staff_permission('customers') then
    raise exception 'You do not have permission to unflag accounts.';
  end if;
  update public.account_flags set cleared_at = now(), cleared_by = auth.uid()
  where account_id = p_account_id and cleared_at is null;
  if not found then
    raise exception 'This account is not flagged.';
  end if;
  insert into public.account_notes (account_id, kind, body, author_id)
  values (p_account_id, 'unflagged', trim(coalesce(p_note, '')), auth.uid());
end;
$$;

create or replace function public.add_account_note(p_account_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  note text := trim(coalesce(p_note, ''));
begin
  if auth.uid() is null or not public.has_staff_permission('customers') then
    raise exception 'You do not have permission to add account notes.';
  end if;
  if not exists (select 1 from auth.users where id = p_account_id) then
    raise exception 'That account was not found.';
  end if;
  if note = '' then
    raise exception 'Write a note first.';
  end if;
  insert into public.account_notes (account_id, kind, body, author_id)
  values (p_account_id, 'note', note, auth.uid());
end;
$$;

-- Accounts by full name, email or phone number, including accounts that have
-- never bought anything. Phone numbers come from the camp form, the only place
-- a household gives one. An empty search lists every flagged account;
-- p_account_id looks up a single account.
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
    contact.guardian_phone,
    u.created_at,
    exists (select 1 from public.staff_roles r where r.user_id = u.id),
    f.flagged_at
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.account_flags f on f.account_id = u.id and f.cleared_at is null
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
  limit 50;
end;
$$;

revoke all on function public.flag_account(uuid, text) from public, anon;
revoke all on function public.unflag_account(uuid, text) from public, anon;
revoke all on function public.add_account_note(uuid, text) from public, anon;
revoke all on function public.find_customer_accounts(text, uuid) from public, anon;
grant execute on function public.flag_account(uuid, text) to authenticated;
grant execute on function public.unflag_account(uuid, text) to authenticated;
grant execute on function public.add_account_note(uuid, text) to authenticated;
grant execute on function public.find_customer_accounts(text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Custom reports: flags and notes need the customers permission too.
-- ---------------------------------------------------------------------------
create or replace function public.report_table_permission(p_table text)
returns text
language sql
immutable
as $$
  select case
    when p_table in ('scholarships') then 'scholarships'
    when p_table in ('audit_log') then 'audit_log'
    when p_table in ('mailer_settings') then 'mailer_settings'
    when p_table in ('account_flags', 'account_notes') then 'customers'
    when p_table like 'staff\_roles' or p_table like 'staff\_permission%' then 'super_admin'
    else null
  end;
$$;

-- Families brought over from the old Allens Lane system.
--
-- imported_accounts: the old system's contact details for a household, one row
--   per account. Staff only (Customers permission).
-- imported_participants: which participants came from the old system.
-- imported_program_history: classes and camp weeks taken in the old system.
--   Kept apart from registrations so sales reports, rosters and capacity
--   only ever count what was sold here.
-- import_old_families(jsonb) loads a batch; undo_old_family_import() removes
-- it again. Both run from the Supabase SQL editor only. The family data itself
-- is never stored in this repository.

create table public.imported_accounts (
  account_id uuid primary key references auth.users(id) on delete cascade,
  old_household_id bigint not null,
  created_account boolean not null,
  phone text check (char_length(coalesce(phone, '')) <= 40),
  street text check (char_length(coalesce(street, '')) <= 250),
  city text check (char_length(coalesce(city, '')) <= 100),
  state text check (char_length(coalesce(state, '')) <= 50),
  zip text check (char_length(coalesce(zip, '')) <= 25),
  emergency_contact text check (char_length(coalesce(emergency_contact, '')) <= 1100),
  other_adults text check (char_length(coalesce(other_adults, '')) <= 1000),
  credit_hold boolean not null default false,
  imported_at timestamptz not null default now()
);

create table public.imported_participants (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  old_person_id bigint not null unique,
  created_participant boolean not null
);
create index imported_participants_account_idx on public.imported_participants (account_id);

create table public.imported_program_history (
  old_registration_id bigint primary key,
  account_id uuid not null references auth.users(id) on delete cascade,
  participant_id uuid references public.participants(id) on delete set null,
  person_name text not null,
  kind text not null check (kind in ('camp', 'class')),
  title text not null,
  session_name text,
  starts_on date,
  ends_on date
);
create index imported_program_history_account_idx on public.imported_program_history (account_id, starts_on desc);
create index imported_program_history_participant_idx on public.imported_program_history (participant_id);

alter table public.imported_accounts enable row level security;
alter table public.imported_participants enable row level security;
alter table public.imported_program_history enable row level security;
revoke all on public.imported_accounts, public.imported_participants, public.imported_program_history
  from anon, authenticated;
grant select on public.imported_accounts, public.imported_participants, public.imported_program_history
  to authenticated;

create policy "Permitted staff can view imported accounts"
on public.imported_accounts for select to authenticated
using ((select public.has_staff_permission('customers')));
create policy "Permitted staff can view imported participants"
on public.imported_participants for select to authenticated
using ((select public.has_staff_permission('customers')));
create policy "Permitted staff can view imported program history"
on public.imported_program_history for select to authenticated
using ((select public.has_staff_permission('customers')));

-- The custom report builder needs the Customers permission for these tables.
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
    when p_table like 'imported\_%' then 'customers'
    when p_table like 'staff\_roles' or p_table like 'staff\_permission%' then 'super_admin'
    else null
  end;
$$;

-- Loads families. Each one looks like
--   {"household": 1, "email": "", "name": "", "phone": "", "street": "",
--    "city": "", "state": "", "zip": "", "emergency": "", "other_adults": "",
--    "credit_hold": false,
--    "children": [{"id": 1, "first": "", "last": "", "born": "2018-01-31"}],
--    "history": [{"id": 1, "child": 1, "person": "", "kind": "camp",
--                 "title": "", "session": "", "starts": "", "ends": ""}]}
-- Safe to run twice: families already imported are skipped. If someone already
-- has an account here with the same email, the children are added to it and
-- its name and password are left alone. No email is sent to anyone.
create or replace function public.import_old_families(p_families jsonb)
returns table (new_accounts integer, matched_accounts integer, already_imported integer,
  children_added integer, history_added integer)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  family jsonb;
  child jsonb;
  v_email text;
  v_account uuid;
  v_participant uuid;
  v_created boolean;
  v_rows integer;
  real_auth boolean := exists (select 1 from information_schema.columns
    where table_schema = 'auth' and table_name = 'users' and column_name = 'instance_id');
begin
  new_accounts := 0; matched_accounts := 0; already_imported := 0; children_added := 0; history_added := 0;
  for family in select value from jsonb_array_elements(p_families) loop
    v_email := lower(trim(family->>'email'));
    v_account := null;
    select id into v_account from auth.users where lower(email) = v_email order by created_at limit 1;
    if v_account is not null and exists (select 1 from public.imported_accounts where account_id = v_account) then
      already_imported := already_imported + 1;
      continue;
    end if;

    v_created := v_account is null;
    if v_created then
      v_account := gen_random_uuid();
      -- A random password nobody knows; parents set their own with
      -- "Forgot password", which proves they own the email address.
      insert into auth.users (id, email, encrypted_password, raw_user_meta_data, created_at, updated_at)
      values (v_account, v_email, extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf', 4)),
        jsonb_build_object('full_name', family->>'name'), now(), now());
      if real_auth then
        execute $sql$
          update auth.users
          set instance_id = '00000000-0000-0000-0000-000000000000',
              aud = 'authenticated', role = 'authenticated', email_confirmed_at = now(),
              raw_app_meta_data = '{"provider":"email","providers":["email"]}'::jsonb,
              confirmation_token = '', recovery_token = '', email_change = '', email_change_token_new = ''
          where id = $1
        $sql$ using v_account;
        execute $sql$
          insert into auth.identities (user_id, provider_id, provider, identity_data, created_at, updated_at)
          values ($1, $1::text, 'email',
            jsonb_build_object('sub', $1::text, 'email', $2, 'email_verified', true), now(), now())
        $sql$ using v_account, v_email;
      end if;
      insert into public.profiles (id, full_name) values (v_account, family->>'name')
      on conflict (id) do update set full_name = excluded.full_name;
      -- The Mailer subscribes every new account by itself. These people have
      -- not agreed to marketing from this system, so they start opted out.
      insert into public.mailer_contacts (email, account_id, status, source, status_reason, unsubscribed_at)
      values (v_email, v_account, 'unsubscribed', 'import', 'Imported from the old system; not opted in', now())
      on conflict (email) do nothing;
      new_accounts := new_accounts + 1;
    else
      matched_accounts := matched_accounts + 1;
    end if;

    insert into public.imported_accounts (account_id, old_household_id, created_account, phone, street, city,
      state, zip, emergency_contact, other_adults, credit_hold)
    values (v_account, (family->>'household')::bigint, v_created, family->>'phone', family->>'street',
      family->>'city', family->>'state', family->>'zip', family->>'emergency', family->>'other_adults',
      coalesce((family->>'credit_hold')::boolean, false));

    for child in select value from jsonb_array_elements(coalesce(family->'children', '[]'::jsonb)) loop
      v_participant := null;
      select id into v_participant from public.participants
      where account_id = v_account and not is_account_holder
        and lower(first_name) = lower(child->>'first') and lower(last_name) = lower(child->>'last')
      limit 1;
      v_created := v_participant is null;
      if v_created then
        insert into public.participants (account_id, first_name, last_name, birth_date)
        values (v_account, child->>'first', child->>'last', (child->>'born')::date)
        returning id into v_participant;
        children_added := children_added + 1;
      end if;
      insert into public.imported_participants (participant_id, account_id, old_person_id, created_participant)
      values (v_participant, v_account, (child->>'id')::bigint, v_created);
    end loop;

    insert into public.imported_program_history (old_registration_id, account_id, participant_id, person_name,
      kind, title, session_name, starts_on, ends_on)
    select (h->>'id')::bigint, v_account, ip.participant_id, h->>'person', h->>'kind', h->>'title',
      h->>'session', (h->>'starts')::date, (h->>'ends')::date
    from jsonb_array_elements(coalesce(family->'history', '[]'::jsonb)) h
    left join public.imported_participants ip on ip.old_person_id = (h->>'child')::bigint
    on conflict (old_registration_id) do nothing;
    get diagnostics v_rows = row_count;
    history_added := history_added + v_rows;
  end loop;
  return next;
end;
$$;

-- Removes imported families. Accounts that have been used since (signed in,
-- registered, bought or saved anything) are kept and only counted.
create or replace function public.undo_old_family_import()
returns table (accounts_removed integer, accounts_kept integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  entry record;
  link record;
  used boolean;
  real_auth boolean := exists (select 1 from information_schema.columns
    where table_schema = 'auth' and table_name = 'users' and column_name = 'last_sign_in_at');
begin
  accounts_removed := 0; accounts_kept := 0;
  for entry in select * from public.imported_accounts loop
    used := false;
    if real_auth then
      execute 'select last_sign_in_at is not null from auth.users where id = $1' into used using entry.account_id;
    end if;
    -- Any row elsewhere that points at the account means it is in use.
    for link in
      select fk.conrelid::regclass as rel, a.attname as col
      from pg_constraint fk
      join pg_class c on c.oid = fk.conrelid
      join pg_attribute a on a.attrelid = fk.conrelid and a.attnum = fk.conkey[1]
      where fk.contype = 'f' and fk.confrelid = 'auth.users'::regclass
        and c.relnamespace = 'public'::regnamespace
        and c.relname not in ('profiles', 'participants', 'mailer_contacts',
          'imported_accounts', 'imported_participants', 'imported_program_history')
    loop
      exit when used;
      execute format('select exists (select 1 from %s where %I = $1)', link.rel, link.col)
        into used using entry.account_id;
    end loop;
    if not used then
      used := exists (select 1 from public.participants p where p.account_id = entry.account_id
        and not exists (select 1 from public.imported_participants i where i.participant_id = p.id));
    end if;

    if used or not entry.created_account then
      accounts_kept := accounts_kept + 1;
    else
      delete from public.mailer_contacts mc
      where mc.account_id = entry.account_id and mc.source = 'import' and mc.status = 'unsubscribed';
      delete from auth.users where id = entry.account_id;
      accounts_removed := accounts_removed + 1;
    end if;
  end loop;
  return next;
end;
$$;

revoke all on function public.import_old_families(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.undo_old_family_import() from public, anon, authenticated, service_role;

-- The account search also covers the old system's phone numbers and the other
-- adults in the household. Otherwise the same as in 20261227170000.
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
    coalesce(contact.guardian_phone, i.phone),
    u.created_at,
    exists (select 1 from public.staff_roles r where r.user_id = u.id),
    f.flagged_at
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.account_flags f on f.account_id = u.id and f.cleared_at is null
  left join public.imported_accounts i on i.account_id = u.id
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
      or (phone_search and strpos(regexp_replace(coalesce(i.phone, ''), '\D', '', 'g'), digits) > 0)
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


-- Every customer account, a page at a time, for the Customers page.
create or replace function public.list_customer_accounts(p_children_only boolean default false,
  p_limit integer default 50, p_offset integer default 0)
returns table (account_id uuid, full_name text, email text, children integer, imported boolean, total bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_staff_permission('customers') then
    raise exception 'You do not have permission to look up customers.';
  end if;
  return query
  select u.id,
    coalesce(nullif(p.full_name, ''), nullif(u.raw_user_meta_data->>'full_name', ''), ''),
    u.email::text,
    coalesce(kids.n, 0)::integer,
    i.account_id is not null,
    count(*) over ()
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.imported_accounts i on i.account_id = u.id
  left join (
    select c.account_id, count(*) as n from public.participants c
    where not c.is_account_holder group by c.account_id
  ) kids on kids.account_id = u.id
  where not exists (select 1 from public.staff_roles r where r.user_id = u.id)
    and (not p_children_only or kids.n > 0)
  order by lower(coalesce(nullif(p.full_name, ''), u.raw_user_meta_data->>'full_name', '')), u.id
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end;
$$;
revoke all on function public.list_customer_accounts(boolean, integer, integer) from public, anon;
grant execute on function public.list_customer_accounts(boolean, integer, integer) to authenticated;

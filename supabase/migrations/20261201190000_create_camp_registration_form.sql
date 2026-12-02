-- Summer camp registration form: camper details, medical and emergency
-- information kept with each child, an aftercare option on camp
-- registrations, and tuition always priced by the database.

create table public.camper_profiles (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  school_grade text,
  tshirt_size text,
  allergies text,
  medications text,
  medical_notes text,
  guardian_name text not null,
  guardian_phone text not null,
  emergency_name text not null,
  emergency_relationship text,
  emergency_phone text not null,
  authorized_pickups text,
  photo_permission boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (char_length(coalesce(school_grade, '')) <= 40),
  check (char_length(coalesce(tshirt_size, '')) <= 20),
  check (char_length(coalesce(allergies, '')) <= 2000),
  check (char_length(coalesce(medications, '')) <= 2000),
  check (char_length(coalesce(medical_notes, '')) <= 4000),
  check (char_length(guardian_name) between 1 and 200),
  check (char_length(guardian_phone) between 7 and 40),
  check (char_length(emergency_name) between 1 and 200),
  check (char_length(coalesce(emergency_relationship, '')) <= 100),
  check (char_length(emergency_phone) between 7 and 40),
  check (char_length(coalesce(authorized_pickups, '')) <= 2000)
);

create index camper_profiles_account_idx on public.camper_profiles (account_id);

alter table public.camper_profiles enable row level security;
revoke all on table public.camper_profiles from anon, authenticated;
grant select, insert, update on table public.camper_profiles to authenticated;

create policy "Families can view their own camper details"
on public.camper_profiles for select to authenticated
using ((select auth.uid()) = account_id or public.is_allens_lane_staff());

create policy "Families can add camper details for their own children"
on public.camper_profiles for insert to authenticated
with check (
  (select auth.uid()) = account_id
  and exists (
    select 1 from public.participants
    where participants.id = camper_profiles.participant_id
      and participants.account_id = (select auth.uid())
  )
);

create policy "Families can update camper details for their own children"
on public.camper_profiles for update to authenticated
using ((select auth.uid()) = account_id)
with check (
  (select auth.uid()) = account_id
  and exists (
    select 1 from public.participants
    where participants.id = camper_profiles.participant_id
      and participants.account_id = (select auth.uid())
  )
);

create trigger audit_camper_profiles
after insert or update or delete on public.camper_profiles
for each row execute function public.write_audit_log();

alter table public.registrations
  add column aftercare boolean not null default false;

-- A family's own registration is always priced from the catalog (plus the
-- aftercare fee for camp weeks), whatever price the request carried.
create or replace function public.price_customer_registration()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  item_row public.catalog_items%rowtype;
  aftercare_cents integer;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  select * into item_row from public.catalog_items where id = new.catalog_item_id;
  if not found then
    raise exception 'This offering is no longer available.';
  end if;
  if new.aftercare and item_row.item_type <> 'camp' then
    new.aftercare := false;
  end if;
  aftercare_cents := case
    when new.aftercare then greatest(coalesce((item_row.metadata->>'aftercare_price_cents')::integer, 0), 0)
    else 0
  end;
  if new.aftercare and aftercare_cents = 0 then
    new.aftercare := false;
  end if;
  new.price_cents := item_row.price_cents + aftercare_cents;
  return new;
end;
$$;

revoke all on function public.price_customer_registration() from public, anon, authenticated;

create trigger price_customer_registration
before insert on public.registrations
for each row execute function public.price_customer_registration();

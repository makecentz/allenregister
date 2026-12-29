-- Each camp age group holds up to 15 campers a week. When a camp group, camp
-- week or class is full, the family is added to its waitlist automatically.
-- Safe to run again. Run 20261229090000_camp_registration_switch.sql first.

-- Remember the aftercare choice while a camper waits.
alter table public.waitlist_entries add column if not exists aftercare boolean not null default false;

-- Campers per age group per week. Keep CAMP_GROUP_CAPACITY in src/lib/camp.ts
-- the same.
create or replace function public.camp_group_capacity()
returns integer language sql immutable as $$ select 15 $$;

-- Is there room for this participant? Internal: callers lock the catalog item
-- first so two families can't take the last space together.
--   Paid campers and checkouts in progress take a space. For camp groups,
--   spaces offered to other families and families ahead in line count too, so
--   a space that opens up goes to the waitlist before anyone new. A family
--   that has been offered a space only needs an actual free space.
create or replace function public.registration_has_space(p_catalog_item_id uuid, p_participant_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  item_row public.catalog_items%rowtype;
  entry_row public.waitlist_entries%rowtype;
  camper_group text;
  taken integer;
  ahead integer;
begin
  select * into item_row from public.catalog_items where id = p_catalog_item_id;
  select * into entry_row from public.waitlist_entries
  where catalog_item_id = p_catalog_item_id and participant_id = p_participant_id
    and status in ('waiting', 'offered')
  order by status, created_at limit 1; -- 'offered' sorts before 'waiting'

  if coalesce(item_row.metadata->>'availability', 'open') = 'waitlist'
    and entry_row.status is distinct from 'offered' then
    return false;
  end if;

  if item_row.capacity is not null then
    select count(*) into taken from public.registrations
    where catalog_item_id = p_catalog_item_id and participant_id <> p_participant_id
      and (status = 'confirmed' or (status = 'pending_payment' and checkout_expires_at > now()));
    if taken >= item_row.capacity then return false; end if;
  end if;

  if item_row.item_type <> 'camp' then return true; end if;
  select age_group into camper_group from public.camper_profiles where participant_id = p_participant_id;
  if camper_group is null then return true; end if;

  select count(*) into taken
  from public.registrations r join public.camper_profiles p on p.participant_id = r.participant_id
  where r.catalog_item_id = p_catalog_item_id and r.participant_id <> p_participant_id
    and p.age_group = camper_group
    and (r.status = 'confirmed' or (r.status = 'pending_payment' and r.checkout_expires_at > now()));
  if entry_row.status = 'offered' then
    return taken < public.camp_group_capacity();
  end if;

  select count(*) into ahead
  from public.waitlist_entries w join public.camper_profiles p on p.participant_id = w.participant_id
  where w.catalog_item_id = p_catalog_item_id and w.participant_id <> p_participant_id
    and p.age_group = camper_group
    and (w.status = 'offered' or (w.status = 'waiting'
      and (entry_row.id is null or (w.created_at, w.id) < (entry_row.created_at, entry_row.id))))
    -- Someone paying right now is already counted above.
    and not exists (select 1 from public.registrations r
      where r.catalog_item_id = w.catalog_item_id and r.participant_id = w.participant_id
        and (r.status = 'confirmed' or (r.status = 'pending_payment' and r.checkout_expires_at > now())));
  return taken + ahead < public.camp_group_capacity();
end;
$$;
revoke all on function public.registration_has_space(uuid, uuid) from public, anon, authenticated;

-- Last check before payment starts. A trigger, so every path that holds a
-- space for payment is covered.
create or replace function public.check_registration_space()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'pending_payment'
    and (old.status <> 'pending_payment' or new.checkout_expires_at is distinct from old.checkout_expires_at) then
    perform 1 from public.catalog_items where id = new.catalog_item_id for update;
    if exists (select 1 from public.catalog_items where id = new.catalog_item_id and item_type = 'camp')
      and not exists (select 1 from public.camper_profiles
        where participant_id = new.participant_id and age_group is not null) then
      raise exception 'Please complete the camp registration form, including the age group, before paying.';
    end if;
    if not public.registration_has_space(new.catalog_item_id, new.participant_id) then
      raise exception 'This offering has reached capacity. Please join the waitlist.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.check_registration_space() from public, anon, authenticated;
drop trigger if exists check_registration_space on public.registrations;
create trigger check_registration_space
before update on public.registrations
for each row execute function public.check_registration_space();

-- Adds the signed-in family's participant to the waitlist when there is no
-- room. Returns 'open' (go ahead and register), 'waitlisted' (just added) or
-- 'already_waiting'. An unpaid draft is removed when the family is waitlisted.
create or replace function public.join_waitlist_if_full(
  p_catalog_item_id uuid, p_participant_id uuid, p_aftercare boolean default false)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := (select auth.uid());
  wants_aftercare boolean := coalesce(p_aftercare, false);
  previous text;
begin
  if caller is null then raise exception 'Sign in is required to register.'; end if;
  if not exists (select 1 from public.participants where id = p_participant_id and account_id = caller) then
    raise exception 'Choose a participant from your household.';
  end if;
  perform 1 from public.catalog_items
  where id = p_catalog_item_id and status = 'published' and item_type in ('class', 'camp')
  for update;
  if not found then raise exception 'This offering is no longer available.'; end if;

  if exists (select 1 from public.catalog_items c join public.camp_seasons s on s.id = c.camp_season_id
      where c.id = p_catalog_item_id and c.item_type = 'camp' and not s.registration_open)
    and not exists (select 1 from public.waitlist_entries
      where account_id = caller and catalog_item_id = p_catalog_item_id
        and participant_id = p_participant_id and status = 'offered') then
    raise exception 'Summer camp registration is not open right now.';
  end if;

  if exists (select 1 from public.registrations
      where catalog_item_id = p_catalog_item_id and participant_id = p_participant_id and account_id = caller
        and (status = 'confirmed' or (status = 'pending_payment' and checkout_expires_at > now())))
    or public.registration_has_space(p_catalog_item_id, p_participant_id) then
    return 'open';
  end if;

  select status into previous from public.waitlist_entries
  where account_id = caller and catalog_item_id = p_catalog_item_id and participant_id = p_participant_id;
  insert into public.waitlist_entries as w (account_id, catalog_item_id, participant_id, aftercare)
  values (caller, p_catalog_item_id, p_participant_id, wants_aftercare)
  on conflict (account_id, catalog_item_id, participant_id) do update set
    aftercare = excluded.aftercare,
    status = case when w.status in ('waiting', 'offered') then w.status else 'waiting' end,
    -- Someone who left the list and comes back joins the end of the line.
    created_at = case when w.status in ('waiting', 'offered') then w.created_at else now() end,
    offered_at = case when w.status = 'offered' then w.offered_at end,
    updated_at = now();

  delete from public.registrations r
  where r.account_id = caller and r.catalog_item_id = p_catalog_item_id
    and r.participant_id = p_participant_id and r.status = 'draft'
    and not exists (select 1 from public.payment_plans where registration_id = r.id);

  return case when previous in ('waiting', 'offered') then 'already_waiting' else 'waitlisted' end;
end;
$$;
revoke all on function public.join_waitlist_if_full(uuid, uuid, boolean) from public, anon;
grant execute on function public.join_waitlist_if_full(uuid, uuid, boolean) to authenticated;

-- Which camp groups are full for a new camper, for the registration form.
-- Counts only, no names.
create or replace function public.full_camp_groups()
returns table (catalog_item_id uuid, age_group text)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, p.age_group
  from public.catalog_items c
  join (
    select r.catalog_item_id, r.participant_id from public.registrations r
    where r.status = 'confirmed' or (r.status = 'pending_payment' and r.checkout_expires_at > now())
    union -- a camper who is both waiting and paying counts once
    select w.catalog_item_id, w.participant_id from public.waitlist_entries w
    where w.status in ('waiting', 'offered')
  ) held on held.catalog_item_id = c.id
  join public.camper_profiles p on p.participant_id = held.participant_id
  where c.item_type = 'camp' and c.status = 'published' and p.age_group is not null
  group by c.id, p.age_group
  having count(*) >= public.camp_group_capacity();
$$;
revoke all on function public.full_camp_groups() from public, anon;
grant execute on function public.full_camp_groups() to authenticated;

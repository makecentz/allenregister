-- Staff can turn registration on and off for a whole camp year. While it is
-- off, the camp page still shows the camp and its weeks, but families can't
-- sign up or start paying for a week. Every year starts switched on.
alter table public.camp_seasons
  add column registration_open boolean not null default true;

-- Families can still finish a checkout that is already open, and a family
-- staff have offered a waitlist spot can still take it. Staff tools and
-- payment confirmations are not affected.
create or replace function public.require_open_camp_registration()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is distinct from new.account_id then
    return new;
  end if;
  if exists (
    select 1
    from public.catalog_items c
    join public.camp_seasons s on s.id = c.camp_season_id
    where c.id = new.catalog_item_id and c.item_type = 'camp' and not s.registration_open
  ) and not exists (
    select 1 from public.waitlist_entries w
    where w.catalog_item_id = new.catalog_item_id
      and w.account_id = new.account_id
      and w.participant_id = new.participant_id
      and w.status = 'offered'
  ) then
    raise exception 'Summer camp registration is not open right now.';
  end if;
  return new;
end;
$$;

revoke all on function public.require_open_camp_registration() from public, anon, authenticated;

create trigger require_open_camp_registration
before insert on public.registrations
for each row execute function public.require_open_camp_registration();

-- Starting (or restarting) checkout sets a new payment hold.
create trigger require_open_camp_registration_to_pay
before update on public.registrations
for each row
when (new.status = 'pending_payment' and new.checkout_expires_at is distinct from old.checkout_expires_at)
execute function public.require_open_camp_registration();

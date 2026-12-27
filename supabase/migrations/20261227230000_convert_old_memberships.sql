-- Optional: turns unexpired memberships from the old system into real ones with
-- the same end date. Nothing else depends on this file.
--
-- A membership without an order is one that came from the old system. It adds
-- no order, so sales and revenue do not change.
alter table public.memberships alter column order_id drop not null;
create unique index memberships_old_system_idx
  on public.memberships (account_id, catalog_item_id) where order_id is null;

-- Safe to run again, for example after importing more accounts.
create or replace function public.convert_old_memberships()
returns table (converted integer, already_members integer, plan_not_found integer)
language plpgsql
security definer
set search_path = public
as $$
begin
  with old as (
    select i.account_id, i.membership_expires_on as ends_on, plan.id as plan_id,
      exists (select 1 from public.memberships m
        where m.account_id = i.account_id and m.status = 'active' and m.expires_at > now()) as is_member
    from public.imported_accounts i
    -- "The Maker (Individual)" in the old system is "The Maker" here.
    left join lateral (
      select c.id from public.catalog_items c
      where c.item_type = 'membership'
        and lower(c.title) = lower(trim(regexp_replace(i.membership_level, '\s*\(.*\)\s*$', '')))
      order by (c.status = 'published') desc, c.created_at limit 1
    ) plan on true
    where i.membership_expires_on >= current_date
  ), added as (
    insert into public.memberships (account_id, catalog_item_id, order_id, starts_at, expires_at)
    -- The old start date is not known: assume a one-year term, never a future start.
    -- Ending at 23:59 UTC keeps the same calendar date in Philadelphia.
    select account_id, plan_id, null,
      least((ends_on - interval '1 year') at time zone 'UTC', now()),
      (ends_on + time '23:59:59') at time zone 'UTC'
    from old where plan_id is not null and not is_member
    on conflict do nothing
    returning 1
  )
  select (select count(*) from added), count(*) filter (where is_member), count(*) filter (where plan_id is null and not is_member)
  into converted, already_members, plan_not_found from old;
  return next;
end;
$$;
revoke all on function public.convert_old_memberships() from public, anon, authenticated, service_role;

-- Undoing the import removes these too, and does not count them as activity.
do $$
declare
  definition text := pg_get_functiondef('public.undo_old_family_import()'::regprocedure);
  check_before text := $x$when 'customer_details' then$x$;
  delete_before text := 'delete from auth.users where id = entry.account_id;';
begin
  if position(check_before in definition) = 0 or position(delete_before in definition) = 0 then
    raise exception 'undo_old_family_import has changed; update this migration';
  end if;
  definition := replace(definition, check_before, $x$when 'memberships' then 'and order_id is not null'
          $x$ || check_before);
  execute replace(definition, delete_before,
    'delete from public.memberships where account_id = entry.account_id and order_id is null;
      ' || delete_before);
end;
$$;

select * from public.convert_old_memberships();

-- Members pay the member price for classes. Camp prices do not change.
--
-- An Individual plan (The Maker) covers one adult, so it applies when the
-- account holder registers themselves. Every other plan covers the household.
alter table public.registrations add column if not exists member_price boolean not null default false;

-- The member price this person gets for this class, or null for the standard
-- price. A blank, zero or higher member price is never used. Runs as the
-- caller, so families can only ask about themselves.
create or replace function public.member_class_price(p_account_id uuid, p_catalog_item_id uuid, p_participant_id uuid)
returns integer
language sql
stable
set search_path = public
as $$
  select (c.metadata->>'member_price_cents')::numeric::integer
  from public.catalog_items c
  where c.id = p_catalog_item_id
    and c.item_type = 'class'
    and case when jsonb_typeof(c.metadata->'member_price_cents') = 'number'
      then (c.metadata->>'member_price_cents')::numeric > 0
        and (c.metadata->>'member_price_cents')::numeric < c.price_cents
      else false end
    and exists (
      select 1 from public.memberships m
      join public.catalog_items plan on plan.id = m.catalog_item_id
      where m.account_id = p_account_id
        and m.status = 'active' and m.starts_at <= now() and m.expires_at > now()
        and (lower(coalesce(plan.audience, '')) <> 'individual'
          or exists (select 1 from public.participants p
            where p.id = p_participant_id and p.account_id = p_account_id and p.is_account_holder))
    );
$$;
revoke all on function public.member_class_price(uuid, uuid, uuid) from public, anon;
grant execute on function public.member_class_price(uuid, uuid, uuid) to authenticated;

-- What an unpaid registration costs today. Membership may have started or
-- ended since it was saved; otherwise the saved price stands.
create or replace function public.registration_price_today(p_registration public.registrations)
returns table (price_cents integer, member_price boolean)
language sql
stable
set search_path = public
as $$
  select
    case
      when offer.price is not null then least(p_registration.price_cents, offer.price)
      when p_registration.member_price then
        (select c.price_cents from public.catalog_items c where c.id = p_registration.catalog_item_id)
      else p_registration.price_cents
    end,
    offer.price is not null
  from (select public.member_class_price(p_registration.account_id, p_registration.catalog_item_id,
    p_registration.participant_id) as price) offer;
$$;
revoke all on function public.registration_price_today(public.registrations) from public, anon;
grant execute on function public.registration_price_today(public.registrations) to authenticated;

-- For the cart and account pages: the signed-in person's unpaid registrations.
create or replace function public.my_draft_registration_prices()
returns table (registration_id uuid, price_cents integer, member_price boolean)
language sql
stable
set search_path = public
as $$
  select r.id, t.price_cents, t.member_price
  from public.registrations r cross join lateral public.registration_price_today(r) t
  where r.account_id = (select auth.uid()) and r.status = 'draft';
$$;
revoke all on function public.my_draft_registration_prices() from public, anon;
grant execute on function public.my_draft_registration_prices() to authenticated;

-- Both functions that set what a registration costs, in full. Each is the
-- earlier version plus the member price. Safe to run this file again.

-- Saving a registration (from 20261201190000).
create or replace function public.price_customer_registration()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  item_row public.catalog_items%rowtype;
  aftercare_cents integer;
  member_cents integer;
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
  member_cents := public.member_class_price(new.account_id, new.catalog_item_id, new.participant_id);
  new.member_price := member_cents is not null;
  if new.member_price then
    new.price_cents := member_cents;
  end if;
  return new;
end;
$$;

-- Starting payment (from 20261125165000).
create or replace function public.reserve_registration_for_payment(p_registration_id uuid)
returns table (registration_id uuid, price_cents integer, title text, checkout_session_id text)
language plpgsql
security definer
set search_path = public
as $$
declare
  registration_row public.registrations%rowtype;
  item_row public.catalog_items%rowtype;
  occupied_count integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in is required to complete registration.';
  end if;

  select * into registration_row
  from public.registrations
  where id = p_registration_id and account_id = (select auth.uid())
  for update;
  if not found then
    raise exception 'Registration was not found.';
  end if;
  if registration_row.status = 'confirmed' then
    raise exception 'This registration has already been confirmed.';
  end if;
  if registration_row.status = 'pending_payment'
    and registration_row.checkout_expires_at > now()
    and registration_row.stripe_checkout_session_id is not null then
    return query select registration_row.id, registration_row.price_cents, ''::text, registration_row.stripe_checkout_session_id;
    return;
  end if;

  select * into item_row
  from public.catalog_items
  where id = registration_row.catalog_item_id
    and status = 'published'
    and item_type in ('class', 'camp')
  for update;
  if not found then
    raise exception 'This offering is no longer available.';
  end if;
  if coalesce(item_row.metadata->>'availability', 'open') = 'waitlist'
    and not exists (
      select 1 from public.waitlist_entries
      where catalog_item_id = registration_row.catalog_item_id
        and account_id = registration_row.account_id
        and participant_id = registration_row.participant_id
        and status = 'offered'
    ) then
    raise exception 'This offering is currently available by waitlist only.';
  end if;

  select count(*)::integer into occupied_count
  from public.registrations
  where catalog_item_id = item_row.id
    and (status = 'confirmed' or (status = 'pending_payment' and checkout_expires_at > now()))
    and id <> registration_row.id;
  if item_row.capacity is not null and occupied_count >= item_row.capacity then
    raise exception 'This offering has reached capacity. Please join the waitlist.';
  end if;

  select t.price_cents, t.member_price
  into registration_row.price_cents, registration_row.member_price
  from public.registration_price_today(registration_row) t;

  update public.registrations
  set price_cents = registration_row.price_cents,
      member_price = registration_row.member_price,
      status = 'pending_payment',
      checkout_expires_at = now() + interval '30 minutes',
      stripe_checkout_session_id = null,
      updated_at = now()
  where id = registration_row.id;
  return query select registration_row.id, registration_row.price_cents, item_row.title, null::text;
end;
$$;

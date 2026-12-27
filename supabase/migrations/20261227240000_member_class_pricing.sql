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

-- Adds the member price to the two functions that set what a registration costs:
-- saving it, and starting payment.
do $$
declare
  pricing text := pg_get_functiondef('public.price_customer_registration()'::regprocedure);
  pricing_before text := 'new.price_cents := item_row.price_cents + aftercare_cents;';
  reserve text := pg_get_functiondef('public.reserve_registration_for_payment(uuid)'::regprocedure);
  reserve_before text := $x$  update public.registrations
  set status = 'pending_payment',$x$;
begin
  if position('member_class_price' in pricing) = 0 then
    if position(pricing_before in pricing) = 0 then
      raise exception 'price_customer_registration has changed; update this migration';
    end if;
    execute replace(pricing, pricing_before, pricing_before || '
  new.member_price := false;
  if public.member_class_price(new.account_id, new.catalog_item_id, new.participant_id) is not null then
    new.price_cents := public.member_class_price(new.account_id, new.catalog_item_id, new.participant_id);
    new.member_price := true;
  end if;');
  end if;
  if position('registration_price_today' in reserve) = 0 then
    if position(reserve_before in reserve) = 0 then
      raise exception 'reserve_registration_for_payment has changed; update this migration';
    end if;
    execute replace(reserve, reserve_before, $x$  select t.price_cents, t.member_price
  into registration_row.price_cents, registration_row.member_price
  from public.registration_price_today(registration_row) t;

  update public.registrations
  set price_cents = registration_row.price_cents,
      member_price = registration_row.member_price,
      status = 'pending_payment',$x$);
  end if;
end;
$$;

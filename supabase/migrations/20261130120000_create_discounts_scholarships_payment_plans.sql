-- Promo codes, scholarships, and installment payment plans.
-- Discounts are reserved when a Stripe Checkout session starts, applied when
-- the signed webhook confirms payment, and released when checkout expires.

-- ---------------------------------------------------------------------------
-- Promo codes
-- ---------------------------------------------------------------------------
create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  description text,
  discount_type text not null check (discount_type in ('percent', 'fixed')),
  percent_off integer check (percent_off between 1 and 100),
  amount_off_cents integer check (amount_off_cents > 0),
  applies_to text[] not null default array['class', 'camp', 'product', 'membership']::text[]
    check (applies_to <@ array['class', 'camp', 'product', 'membership']::text[] and cardinality(applies_to) > 0),
  min_subtotal_cents integer not null default 0 check (min_subtotal_cents >= 0),
  starts_at timestamptz,
  ends_at timestamptz,
  max_redemptions integer check (max_redemptions > 0),
  max_per_account integer check (max_per_account > 0),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (discount_type = 'percent' and percent_off is not null and amount_off_cents is null)
    or (discount_type = 'fixed' and amount_off_cents is not null and percent_off is null)
  ),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create unique index promo_codes_code_idx on public.promo_codes (upper(code));

alter table public.promo_codes enable row level security;
revoke all on public.promo_codes from anon, authenticated;
grant select, insert, update on public.promo_codes to authenticated;

create policy "Staff can manage promo codes"
on public.promo_codes for all to authenticated
using (public.is_allens_lane_staff())
with check (public.is_allens_lane_staff());

-- Scholarship applications include household income, so only administrators
-- (not every staff member) can read and review them.
create or replace function public.is_allens_lane_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.staff_roles where user_id = auth.uid() and role = 'admin');
$$;

revoke all on function public.is_allens_lane_admin() from public;
grant execute on function public.is_allens_lane_admin() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Scholarships (application and award on one record)
-- ---------------------------------------------------------------------------
create table public.scholarships (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  participant_id uuid references public.participants(id) on delete set null,
  program_interest text,
  household_size integer not null check (household_size between 1 and 20),
  income_range text not null check (income_range in ('under_35k', '35k_60k', '60k_90k', '90k_plus', 'prefer_not')),
  requested_percent integer not null check (requested_percent in (25, 50, 75, 100)),
  reason text not null check (char_length(reason) between 20 and 2000),
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'declined', 'withdrawn')),
  award_percent integer check (award_percent between 1 and 100),
  award_budget_cents integer check (award_budget_cents > 0),
  used_cents integer not null default 0 check (used_cents >= 0),
  valid_until date,
  staff_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    status <> 'approved'
    or (award_percent is not null and award_budget_cents is not null and valid_until is not null)
  ),
  check (award_budget_cents is null or used_cents <= award_budget_cents)
);

create index scholarships_account_idx on public.scholarships (account_id, status, valid_until);
create index scholarships_review_idx on public.scholarships (status, created_at);

alter table public.scholarships enable row level security;
revoke all on public.scholarships from anon, authenticated;
grant select, insert, update on public.scholarships to authenticated;

create policy "Customers can view their own scholarships"
on public.scholarships for select to authenticated
using ((select auth.uid()) = account_id or public.is_allens_lane_admin());

create policy "Customers can apply for a scholarship"
on public.scholarships for insert to authenticated
with check (
  (select auth.uid()) = account_id
  and status = 'submitted'
  and award_percent is null
  and award_budget_cents is null
  and used_cents = 0
  and reviewed_by is null
  and (
    participant_id is null
    or exists (
      select 1 from public.participants
      where participants.id = scholarships.participant_id
        and participants.account_id = (select auth.uid())
    )
  )
);

create policy "Customers can withdraw a pending application"
on public.scholarships for update to authenticated
using ((select auth.uid()) = account_id and status = 'submitted')
with check ((select auth.uid()) = account_id and status = 'withdrawn' and award_percent is null);

create policy "Administrators can review scholarships"
on public.scholarships for update to authenticated
using (public.is_allens_lane_admin())
with check (public.is_allens_lane_admin());

-- ---------------------------------------------------------------------------
-- Discount ledger (promo codes and scholarship awards)
-- ---------------------------------------------------------------------------
create table public.discount_applications (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('promo', 'scholarship')),
  promo_code_id uuid references public.promo_codes(id) on delete restrict,
  scholarship_id uuid references public.scholarships(id) on delete restrict,
  account_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(id) on delete cascade,
  registration_id uuid references public.registrations(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'reserved' check (status in ('reserved', 'applied', 'released')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  check (num_nonnulls(order_id, registration_id) = 1),
  check (
    (source = 'promo' and promo_code_id is not null and scholarship_id is null)
    or (source = 'scholarship' and scholarship_id is not null and promo_code_id is null)
  )
);

create unique index discount_applications_order_active_idx
  on public.discount_applications (order_id, source)
  where status in ('reserved', 'applied');
create unique index discount_applications_registration_active_idx
  on public.discount_applications (registration_id, source)
  where status in ('reserved', 'applied');
create index discount_applications_promo_idx
  on public.discount_applications (promo_code_id, status, expires_at);
create index discount_applications_scholarship_idx
  on public.discount_applications (scholarship_id, status, expires_at);

alter table public.discount_applications enable row level security;
revoke all on public.discount_applications from anon, authenticated;
grant select on public.discount_applications to authenticated;

create policy "Customers and staff can view discount applications"
on public.discount_applications for select to authenticated
using ((select auth.uid()) = account_id or public.is_allens_lane_staff());

alter table public.orders
  add column if not exists discount_cents integer not null default 0 check (discount_cents >= 0);
alter table public.registrations
  add column if not exists discount_cents integer not null default 0 check (discount_cents >= 0);

-- Releases stale reservations, then reserves a promo code and (for class/camp
-- registrations) any active scholarship. Returns the amounts reserved.
create or replace function public.reserve_checkout_discounts(
  p_account_id uuid,
  p_order_id uuid default null,
  p_registration_id uuid default null,
  p_promo_code text default null
)
returns table (promo_cents integer, scholarship_cents integer, promo_label text)
language plpgsql
security definer
set search_path = public
as $$
declare
  promo_row public.promo_codes%rowtype;
  scholarship_row public.scholarships%rowtype;
  base_total integer := 0;
  eligible_total integer := 0;
  item_kind text;
  promo_amount integer := 0;
  scholarship_amount integer := 0;
  used_count integer;
  account_count integer;
  held_scholarship integer;
  label text := null;
begin
  if num_nonnulls(p_order_id, p_registration_id) <> 1 then
    raise exception 'A single order or registration is required.';
  end if;

  update public.discount_applications
  set status = 'released'
  where status = 'reserved'
    and ((p_order_id is not null and order_id = p_order_id)
      or (p_registration_id is not null and registration_id = p_registration_id));

  if p_order_id is not null then
    perform 1 from public.orders where id = p_order_id and account_id = p_account_id for update;
    if not found then
      raise exception 'Order was not found.';
    end if;
    select coalesce(sum(unit_amount_cents * quantity), 0)::integer into base_total
    from public.order_items where order_id = p_order_id;
  else
    select registrations.price_cents, catalog_items.item_type into base_total, item_kind
    from public.registrations
    join public.catalog_items on catalog_items.id = registrations.catalog_item_id
    where registrations.id = p_registration_id and registrations.account_id = p_account_id
    for update of registrations;
    if not found then
      raise exception 'Registration was not found.';
    end if;
  end if;

  if nullif(trim(coalesce(p_promo_code, '')), '') is not null then
    select * into promo_row
    from public.promo_codes
    where upper(code) = upper(trim(p_promo_code))
    for update;
    if not found
      or not promo_row.is_active
      or (promo_row.starts_at is not null and promo_row.starts_at > now())
      or (promo_row.ends_at is not null and promo_row.ends_at <= now()) then
      raise exception 'That promo code is not valid.';
    end if;

    if p_order_id is not null then
      select coalesce(sum(unit_amount_cents * quantity), 0)::integer into eligible_total
      from public.order_items
      where order_id = p_order_id and item_type = any (promo_row.applies_to);
    elsif item_kind = any (promo_row.applies_to) then
      eligible_total := base_total;
    end if;
    if eligible_total <= 0 then
      raise exception 'That promo code does not apply to these items.';
    end if;
    if base_total < promo_row.min_subtotal_cents then
      raise exception 'That promo code requires a larger purchase.';
    end if;

    select count(*)::integer into used_count
    from public.discount_applications
    where promo_code_id = promo_row.id
      and (status = 'applied' or (status = 'reserved' and expires_at > now()));
    if promo_row.max_redemptions is not null and used_count >= promo_row.max_redemptions then
      raise exception 'That promo code has reached its limit.';
    end if;
    select count(*)::integer into account_count
    from public.discount_applications
    where promo_code_id = promo_row.id
      and account_id = p_account_id
      and (status = 'applied' or (status = 'reserved' and expires_at > now()));
    if promo_row.max_per_account is not null and account_count >= promo_row.max_per_account then
      raise exception 'You have already used that promo code.';
    end if;

    if promo_row.discount_type = 'percent' then
      promo_amount := round(eligible_total * promo_row.percent_off / 100.0)::integer;
      label := promo_row.percent_off || '% off';
    else
      promo_amount := promo_row.amount_off_cents;
      label := '$' || to_char(promo_row.amount_off_cents / 100.0, 'FM999990.00') || ' off';
    end if;
    promo_amount := least(promo_amount, eligible_total);
    if promo_amount > 0 then
      insert into public.discount_applications
        (source, promo_code_id, account_id, order_id, registration_id, amount_cents, expires_at)
      values
        ('promo', promo_row.id, p_account_id, p_order_id, p_registration_id, promo_amount, now() + interval '35 minutes');
    end if;
  end if;

  if p_registration_id is not null then
    select * into scholarship_row
    from public.scholarships
    where account_id = p_account_id
      and status = 'approved'
      and valid_until >= current_date
      and used_cents < award_budget_cents
    order by award_percent desc, valid_until asc
    limit 1
    for update;
    if found then
      select coalesce(sum(amount_cents), 0)::integer into held_scholarship
      from public.discount_applications
      where scholarship_id = scholarship_row.id
        and status = 'reserved'
        and expires_at > now();
      scholarship_amount := least(
        round((base_total - promo_amount) * scholarship_row.award_percent / 100.0)::integer,
        scholarship_row.award_budget_cents - scholarship_row.used_cents - held_scholarship
      );
      if scholarship_amount > 0 then
        insert into public.discount_applications
          (source, scholarship_id, account_id, registration_id, amount_cents, expires_at)
        values
          ('scholarship', scholarship_row.id, p_account_id, p_registration_id, scholarship_amount, now() + interval '35 minutes');
      else
        scholarship_amount := 0;
      end if;
    end if;
  end if;

  return query select promo_amount, scholarship_amount, label;
end;
$$;

create or replace function public.finalize_checkout_discounts(
  p_order_id uuid default null,
  p_registration_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  application_row public.discount_applications%rowtype;
  total_applied integer := 0;
begin
  for application_row in
    select * from public.discount_applications
    where ((p_order_id is not null and order_id = p_order_id)
        or (p_registration_id is not null and registration_id = p_registration_id))
      and status = 'reserved'
    for update
  loop
    if application_row.source = 'scholarship' then
      update public.scholarships
      set used_cents = least(award_budget_cents, used_cents + application_row.amount_cents),
          updated_at = now()
      where id = application_row.scholarship_id;
    end if;
    update public.discount_applications
    set status = 'applied', applied_at = now()
    where id = application_row.id;
  end loop;

  select coalesce(sum(amount_cents), 0)::integer into total_applied
  from public.discount_applications
  where ((p_order_id is not null and order_id = p_order_id)
      or (p_registration_id is not null and registration_id = p_registration_id))
    and status = 'applied';
  if p_order_id is not null then
    update public.orders set discount_cents = total_applied where id = p_order_id;
  else
    update public.registrations set discount_cents = total_applied where id = p_registration_id;
  end if;
  return total_applied;
end;
$$;

create or replace function public.release_checkout_discounts(
  p_order_id uuid default null,
  p_registration_id uuid default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.discount_applications
  set status = 'released'
  where ((p_order_id is not null and order_id = p_order_id)
      or (p_registration_id is not null and registration_id = p_registration_id))
    and status = 'reserved';
  return 'released';
end;
$$;

-- Gift certificates now cover only what remains after promo and scholarship
-- discounts, so a customer is never credited more than they owe.
create or replace function public.reserve_gift_certificate_redemption(
  p_code text,
  p_order_id uuid default null,
  p_registration_id uuid default null
)
returns table (redemption_id uuid, amount_cents integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  certificate_row public.gift_certificates%rowtype;
  target_amount integer;
  discount_amount integer;
  held_amount integer;
  available_amount integer;
  created_redemption_id uuid;
begin
  if num_nonnulls(p_order_id, p_registration_id) <> 1 then
    raise exception 'A single order or registration is required.';
  end if;

  update public.gift_certificate_redemptions
  set status = 'released'
  where status = 'reserved'
    and ((p_order_id is not null and order_id = p_order_id)
      or (p_registration_id is not null and registration_id = p_registration_id));

  select * into certificate_row
  from public.gift_certificates
  where upper(code) = upper(trim(p_code))
    and status = 'issued'
    and balance_cents > 0
  for update;
  if not found then
    raise exception 'That gift certificate is not available.';
  end if;

  select coalesce(sum(gift_certificate_redemptions.amount_cents), 0)::integer into held_amount
  from public.gift_certificate_redemptions
  where gift_certificate_id = certificate_row.id
    and status = 'reserved'
    and expires_at > now();
  available_amount := certificate_row.balance_cents - held_amount;
  if available_amount <= 0 then
    raise exception 'That gift certificate has no available balance.';
  end if;

  if p_order_id is not null then
    select subtotal_cents into target_amount from public.orders where id = p_order_id for update;
  else
    select price_cents into target_amount from public.registrations where id = p_registration_id for update;
  end if;
  select coalesce(sum(discount_applications.amount_cents), 0)::integer into discount_amount
  from public.discount_applications
  where ((p_order_id is not null and order_id = p_order_id)
      or (p_registration_id is not null and registration_id = p_registration_id))
    and status in ('reserved', 'applied');
  target_amount := coalesce(target_amount, 0) - discount_amount;
  if target_amount <= 0 then
    raise exception 'Nothing remains to pay with a gift certificate.';
  end if;

  insert into public.gift_certificate_redemptions (gift_certificate_id, order_id, registration_id, amount_cents, expires_at)
  values (certificate_row.id, p_order_id, p_registration_id, least(available_amount, target_amount), now() + interval '30 minutes')
  returning id, gift_certificate_redemptions.amount_cents into created_redemption_id, target_amount;
  return query select created_redemption_id, target_amount;
end;
$$;

-- ---------------------------------------------------------------------------
-- Payment plans (class and camp registrations paid in monthly installments)
-- ---------------------------------------------------------------------------
create table public.payment_plans (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  registration_id uuid not null references public.registrations(id) on delete restrict,
  total_cents integer not null check (total_cents > 0),
  installment_count integer not null check (installment_count between 2 and 6),
  installment_cents integer not null check (installment_cents > 0),
  first_payment_cents integer not null check (first_payment_cents > 0),
  paid_count integer not null default 0 check (paid_count >= 0),
  paid_cents integer not null default 0 check (paid_cents >= 0),
  status text not null default 'pending' check (status in ('pending', 'active', 'past_due', 'completed', 'cancelled')),
  stripe_checkout_session_id text unique,
  stripe_subscription_id text unique,
  next_payment_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index payment_plans_registration_open_idx
  on public.payment_plans (registration_id)
  where status in ('pending', 'active', 'past_due', 'completed');
create index payment_plans_account_idx on public.payment_plans (account_id, created_at desc);
create index payment_plans_status_idx on public.payment_plans (status, next_payment_at);

create table public.payment_plan_installments (
  id uuid primary key default gen_random_uuid(),
  payment_plan_id uuid not null references public.payment_plans(id) on delete cascade,
  stripe_invoice_id text not null unique,
  amount_cents integer not null check (amount_cents >= 0),
  paid_at timestamptz not null default now()
);

create index payment_plan_installments_plan_idx on public.payment_plan_installments (payment_plan_id, paid_at);

alter table public.payment_plans enable row level security;
alter table public.payment_plan_installments enable row level security;
revoke all on public.payment_plans, public.payment_plan_installments from anon, authenticated;
grant select on public.payment_plans, public.payment_plan_installments to authenticated;

create policy "Customers and staff can view payment plans"
on public.payment_plans for select to authenticated
using ((select auth.uid()) = account_id or public.is_allens_lane_staff());

create policy "Customers and staff can view installments"
on public.payment_plan_installments for select to authenticated
using (exists (
  select 1 from public.payment_plans
  where payment_plans.id = payment_plan_installments.payment_plan_id
    and (payment_plans.account_id = (select auth.uid()) or public.is_allens_lane_staff())
));

-- Records one paid invoice. Returns 'completed' when the final installment
-- lands, 'recorded' for earlier ones, and 'duplicate' for repeated webhooks.
create or replace function public.record_payment_plan_installment(
  p_payment_plan_id uuid,
  p_invoice_id text,
  p_amount_cents integer,
  p_subscription_id text,
  p_next_payment_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  plan_row public.payment_plans%rowtype;
begin
  select * into plan_row from public.payment_plans where id = p_payment_plan_id for update;
  if not found then
    raise exception 'Payment plan was not found.';
  end if;
  insert into public.payment_plan_installments (payment_plan_id, stripe_invoice_id, amount_cents)
  values (p_payment_plan_id, p_invoice_id, p_amount_cents)
  on conflict (stripe_invoice_id) do nothing;
  if not found then
    return 'duplicate';
  end if;
  update public.payment_plans
  set paid_count = paid_count + 1,
      paid_cents = paid_cents + p_amount_cents,
      stripe_subscription_id = coalesce(stripe_subscription_id, p_subscription_id),
      status = case when paid_count + 1 >= installment_count then 'completed' else 'active' end,
      next_payment_at = case when paid_count + 1 >= installment_count then null else p_next_payment_at end,
      updated_at = now()
  where id = p_payment_plan_id;
  return case when plan_row.paid_count + 1 >= plan_row.installment_count then 'completed' else 'recorded' end;
end;
$$;

revoke all on function public.reserve_checkout_discounts(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.finalize_checkout_discounts(uuid, uuid) from public, anon, authenticated;
revoke all on function public.release_checkout_discounts(uuid, uuid) from public, anon, authenticated;
revoke all on function public.reserve_gift_certificate_redemption(text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.record_payment_plan_installment(uuid, text, integer, text, timestamptz) from public, anon, authenticated;

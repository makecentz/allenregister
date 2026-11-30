-- Household account credit.
--
-- When a family does not use a class they paid for, staff can turn it into
-- credit on the family's account instead of a refund. Credit can then be
-- spent at checkout on another class (for anyone in the household), a shop
-- product or a membership. Staff can also add or remove credit by hand.
--
-- The balance is the sum of the ledger. Checkout reserves credit while the
-- customer is on Stripe (like gift certificates) and the Stripe webhook turns
-- the hold into a ledger entry once payment succeeds.

create table public.account_credit_entries (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  amount_cents integer not null check (amount_cents <> 0),
  kind text not null check (kind in ('unused_class', 'staff_adjustment', 'checkout')),
  note text check (note is null or char_length(note) <= 500),
  source_registration_id uuid references public.registrations(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  registration_id uuid references public.registrations(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index account_credit_entries_account_idx on public.account_credit_entries (account_id, created_at desc);
-- A class can only be turned into credit once.
create unique index account_credit_unused_class_idx
  on public.account_credit_entries (source_registration_id) where kind = 'unused_class';

create table public.account_credit_holds (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(id) on delete cascade,
  registration_id uuid references public.registrations(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'reserved' check (status in ('reserved', 'applied', 'released')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  check (num_nonnulls(order_id, registration_id) = 1)
);
create unique index account_credit_holds_order_idx
  on public.account_credit_holds (order_id) where status in ('reserved', 'applied');
create unique index account_credit_holds_registration_idx
  on public.account_credit_holds (registration_id) where status in ('reserved', 'applied');
create index account_credit_holds_account_idx on public.account_credit_holds (account_id, status, expires_at);

alter table public.account_credit_entries enable row level security;
alter table public.account_credit_holds enable row level security;
revoke all on public.account_credit_entries, public.account_credit_holds from anon, authenticated;
grant select on public.account_credit_entries, public.account_credit_holds to authenticated;

create policy "Families and staff can view account credit"
on public.account_credit_entries for select to authenticated
using ((select auth.uid()) = account_id or public.is_allens_lane_staff());

create policy "Families and staff can view account credit holds"
on public.account_credit_holds for select to authenticated
using ((select auth.uid()) = account_id or public.is_allens_lane_staff());

create trigger audit_account_credit_entries
after insert or update or delete on public.account_credit_entries
for each row execute function public.write_audit_log();

-- Balance and the part not held by an open checkout.
create or replace function public.account_credit_summary(p_account_id uuid)
returns table (balance_cents integer, available_cents integer)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  claims_role text := coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '');
begin
  if claims_role <> 'service_role'
     and (auth.uid() is null or (auth.uid() <> p_account_id and not public.is_allens_lane_staff())) then
    raise exception 'Not allowed.';
  end if;
  return query
    select b.total, b.total - coalesce((
        select sum(h.amount_cents)::integer from account_credit_holds h
        where h.account_id = p_account_id and h.status = 'reserved' and h.expires_at > now()), 0)
    from (select coalesce(sum(e.amount_cents), 0)::integer total
          from account_credit_entries e where e.account_id = p_account_id) b;
end;
$$;
revoke all on function public.account_credit_summary(uuid) from public, anon;
grant execute on function public.account_credit_summary(uuid) to authenticated;

-- Holds credit for an order or registration that is going to Stripe. Credit
-- covers only what is left after promo codes, scholarships and gift
-- certificates. Returns the amount held (0 when there is no credit).
create or replace function public.reserve_account_credit(
  p_account_id uuid,
  p_order_id uuid default null,
  p_registration_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  target_amount integer;
  discount_amount integer;
  gift_amount integer;
  available_amount integer;
  held integer;
begin
  if num_nonnulls(p_order_id, p_registration_id) <> 1 then
    raise exception 'A single order or registration is required.';
  end if;
  perform pg_advisory_xact_lock(hashtext('account_credit:' || p_account_id::text));

  update account_credit_holds set status = 'released'
  where status = 'reserved'
    and ((p_order_id is not null and order_id = p_order_id)
      or (p_registration_id is not null and registration_id = p_registration_id));

  if p_order_id is not null then
    select subtotal_cents into target_amount from orders
    where id = p_order_id and account_id = p_account_id;
  else
    select price_cents into target_amount from registrations
    where id = p_registration_id and account_id = p_account_id;
  end if;
  if target_amount is null then
    raise exception 'That purchase was not found.';
  end if;

  select coalesce(sum(amount_cents), 0)::integer into discount_amount
  from discount_applications
  where ((p_order_id is not null and order_id = p_order_id)
      or (p_registration_id is not null and registration_id = p_registration_id))
    and status in ('reserved', 'applied');
  select coalesce(sum(amount_cents), 0)::integer into gift_amount
  from gift_certificate_redemptions
  where ((p_order_id is not null and order_id = p_order_id)
      or (p_registration_id is not null and registration_id = p_registration_id))
    and status in ('reserved', 'applied');
  target_amount := target_amount - discount_amount - gift_amount;

  select available_cents into available_amount from public.account_credit_summary(p_account_id);
  held := least(greatest(available_amount, 0), greatest(target_amount, 0));
  if held <= 0 then
    return 0;
  end if;
  insert into account_credit_holds (account_id, order_id, registration_id, amount_cents, expires_at)
  values (p_account_id, p_order_id, p_registration_id, held, now() + interval '30 minutes');
  return held;
end;
$$;

-- Called by the Stripe webhook after payment: spends the held credit.
create or replace function public.finalize_account_credit(
  p_order_id uuid default null,
  p_registration_id uuid default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  hold_row account_credit_holds%rowtype;
  balance integer;
begin
  for hold_row in
    select * from account_credit_holds
    where ((p_order_id is not null and order_id = p_order_id)
        or (p_registration_id is not null and registration_id = p_registration_id))
      and status = 'reserved'
    for update
  loop
    perform pg_advisory_xact_lock(hashtext('account_credit:' || hold_row.account_id::text));
    select coalesce(sum(amount_cents), 0)::integer into balance
    from account_credit_entries where account_id = hold_row.account_id;
    if balance < hold_row.amount_cents then
      raise exception 'Account credit balance is no longer available.';
    end if;
    insert into account_credit_entries (account_id, amount_cents, kind, note, order_id, registration_id)
    values (hold_row.account_id, -hold_row.amount_cents, 'checkout', 'Used at checkout',
            hold_row.order_id, hold_row.registration_id);
    update account_credit_holds set status = 'applied', applied_at = now() where id = hold_row.id;
  end loop;
  return 'applied';
end;
$$;

create or replace function public.release_account_credit(
  p_order_id uuid default null,
  p_registration_id uuid default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  update account_credit_holds set status = 'released'
  where ((p_order_id is not null and order_id = p_order_id)
      or (p_registration_id is not null and registration_id = p_registration_id))
    and status = 'reserved';
  return 'released';
end;
$$;

revoke all on function public.reserve_account_credit(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.finalize_account_credit(uuid, uuid) from public, anon, authenticated;
revoke all on function public.release_account_credit(uuid, uuid) from public, anon, authenticated;

-- Staff: turn a paid class the family will not use into account credit. The
-- registration is cancelled, which frees the seat.
create or replace function public.convert_registration_to_credit(
  p_registration_id uuid,
  p_amount_cents integer,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  reg registrations%rowtype;
  entry_id uuid;
begin
  if auth.uid() is null or not public.is_allens_lane_staff() then
    raise exception 'Only staff can issue account credit.';
  end if;
  select * into reg from registrations where id = p_registration_id for update;
  if not found or reg.status <> 'confirmed' then
    raise exception 'Only a confirmed registration can be turned into credit.';
  end if;
  if exists (select 1 from payment_plans where registration_id = reg.id and status in ('active', 'past_due')) then
    raise exception 'This class is on a payment plan that is not finished. Cancel the plan first.';
  end if;
  if p_amount_cents is null or p_amount_cents < 1 or p_amount_cents > reg.price_cents then
    raise exception 'The credit must be between $0.01 and the class price.';
  end if;
  update registrations set status = 'cancelled', updated_at = now() where id = reg.id;
  insert into account_credit_entries (account_id, amount_cents, kind, note, source_registration_id, created_by)
  values (reg.account_id, p_amount_cents, 'unused_class', nullif(left(trim(coalesce(p_note, '')), 500), ''), reg.id, auth.uid())
  returning id into entry_id;
  return entry_id;
end;
$$;
revoke all on function public.convert_registration_to_credit(uuid, integer, text) from public, anon;
grant execute on function public.convert_registration_to_credit(uuid, integer, text) to authenticated;

-- Staff: add (positive) or remove (negative) credit by hand, with a reason.
create or replace function public.adjust_account_credit(
  p_account_id uuid,
  p_amount_cents integer,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  available integer;
  entry_id uuid;
begin
  if auth.uid() is null or not public.is_allens_lane_staff() then
    raise exception 'Only staff can change account credit.';
  end if;
  if p_amount_cents is null or p_amount_cents = 0 or abs(p_amount_cents) > 1000000 then
    raise exception 'Enter an amount other than zero, up to $10,000.';
  end if;
  if char_length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Add a reason for the change.';
  end if;
  perform pg_advisory_xact_lock(hashtext('account_credit:' || p_account_id::text));
  if p_amount_cents < 0 then
    select available_cents into available from public.account_credit_summary(p_account_id);
    if available + p_amount_cents < 0 then
      raise exception 'That would take the balance below zero.';
    end if;
  end if;
  insert into account_credit_entries (account_id, amount_cents, kind, note, created_by)
  values (p_account_id, p_amount_cents, 'staff_adjustment', left(trim(p_note), 500), auth.uid())
  returning id into entry_id;
  return entry_id;
end;
$$;
revoke all on function public.adjust_account_credit(uuid, integer, text) from public, anon;
grant execute on function public.adjust_account_credit(uuid, integer, text) to authenticated;

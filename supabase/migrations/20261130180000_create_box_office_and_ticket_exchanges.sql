-- Box office sales and ticket exchanges.
--
-- Box office: staff sell tickets in person or over the phone. The buyer does
-- not need an Allens Lane account; when their email matches an account the
-- tickets also appear in that account's ticket wallet. Cash, check, a card
-- taken on another reader, and complimentary tickets are issued at once. A
-- card entered on Stripe's checkout page is issued when Stripe confirms it,
-- through the same webhook as online orders.
--
-- Exchanges: staff move issued tickets to another date, event or ticket type.
-- The old tickets are marked exchanged, their seats are released, and new
-- tickets are issued in a new order that is linked back to the original.

-- 1. Ticket orders can come from the box office or an exchange.
alter table public.ticket_orders alter column account_id drop not null;
alter table public.ticket_orders
  add column sales_channel text not null default 'online'
    check (sales_channel in ('online', 'box_office', 'exchange')),
  add column payment_method text
    check (payment_method in ('stripe', 'cash', 'check', 'card_other', 'comp', 'waived', 'none')),
  add column buyer_name text check (buyer_name is null or char_length(buyer_name) <= 200),
  add column buyer_email text check (buyer_email is null or char_length(buyer_email) <= 320),
  add column sold_by uuid references auth.users(id) on delete set null,
  add column staff_note text check (staff_note is null or char_length(staff_note) <= 1000),
  add column exchanged_from_order_id uuid references public.ticket_orders(id) on delete restrict;

alter table public.ticket_orders
  add constraint ticket_orders_online_account_check
    check (sales_channel <> 'online' or account_id is not null);

create index ticket_orders_channel_idx on public.ticket_orders (sales_channel, created_at desc);
create index ticket_orders_exchanged_from_idx on public.ticket_orders (exchanged_from_order_id);

-- Customers may only start ordinary online orders for themselves.
drop policy if exists "Customers can create their own pending ticket orders" on public.ticket_orders;
create policy "Customers can create their own pending ticket orders"
on public.ticket_orders for insert to authenticated
with check (
  (select auth.uid()) = account_id
  and status = 'pending_payment'
  and sales_channel = 'online'
  and payment_method is null
  and sold_by is null
  and exchanged_from_order_id is null
);

-- 2. Exchanges.
create table public.ticket_exchanges (
  id uuid primary key default gen_random_uuid(),
  from_order_id uuid not null references public.ticket_orders(id) on delete restrict,
  to_order_id uuid not null references public.ticket_orders(id) on delete restrict,
  ticket_count integer not null check (ticket_count > 0),
  -- Positive: the customer owed more. Negative: the new tickets cost less.
  price_difference_cents integer not null,
  settlement text not null
    check (settlement in ('none', 'cash', 'check', 'card_other', 'waived', 'stripe_refund')),
  stripe_refund_id text,
  staff_note text check (staff_note is null or char_length(staff_note) <= 1000),
  exchanged_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index ticket_exchanges_from_idx on public.ticket_exchanges (from_order_id);
create index ticket_exchanges_to_idx on public.ticket_exchanges (to_order_id);

alter table public.ticket_exchanges enable row level security;
revoke all on public.ticket_exchanges from anon, authenticated;
grant select on public.ticket_exchanges to authenticated;
create policy "Staff can view ticket exchanges"
on public.ticket_exchanges for select to authenticated
using (public.is_allens_lane_staff());

alter table public.tickets drop constraint if exists tickets_status_check;
alter table public.tickets add constraint tickets_status_check
  check (status in ('reserved', 'issued', 'checked_in', 'cancelled', 'refunded', 'exchanged'));
alter table public.tickets
  add column exchange_id uuid references public.ticket_exchanges(id) on delete set null;

create trigger audit_ticket_exchanges
after insert or update or delete on public.ticket_exchanges
for each row execute function public.write_audit_log();

-- 3. Helpers.
-- Validates [{"ticket_type_id": "...", "quantity": n}, ...] for one session and
-- returns one row per ticket type with its price.
create or replace function public.box_office_lines(p_session_id uuid, p_items jsonb)
returns table (ticket_type_id uuid, quantity integer, price_cents integer, capacity integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  qty integer;
  type_row public.ticket_types%rowtype;
  seen uuid[] := array[]::uuid[];
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Choose at least one ticket.';
  end if;
  for item in select * from jsonb_array_elements(p_items) loop
    qty := (item->>'quantity')::integer;
    if qty is null or qty = 0 then continue; end if;
    if qty < 0 or qty > 50 then raise exception 'Ticket quantities must be between 1 and 50.'; end if;
    select * into type_row
    from public.ticket_types
    where id = (item->>'ticket_type_id')::uuid
      and event_session_id = p_session_id
      and is_active
    for update;
    if not found then raise exception 'That ticket type is not available for this event date.'; end if;
    if type_row.id = any(seen) then raise exception 'Each ticket type can only be listed once.'; end if;
    seen := seen || type_row.id;
    ticket_type_id := type_row.id;
    quantity := qty;
    price_cents := type_row.price_cents;
    capacity := type_row.capacity;
    return next;
  end loop;
  if cardinality(seen) = 0 then raise exception 'Choose at least one ticket.'; end if;
end;
$$;

revoke all on function public.box_office_lines(uuid, jsonb) from public, anon, authenticated;

-- 4. Box office sale. Runs as the signed-in staff member so the audit log
-- records who sold the tickets.
create or replace function public.create_box_office_order(
  p_session_id uuid,
  p_items jsonb,
  p_payment_method text,
  p_buyer_name text,
  p_buyer_email text,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  staff_id uuid := auth.uid();
  line record;
  order_id uuid;
  total integer := 0;
  v_email text := nullif(lower(trim(coalesce(p_buyer_email, ''))), '');
  v_name text := nullif(trim(coalesce(p_buyer_name, '')), '');
  linked_account uuid;
  is_paid boolean := p_payment_method <> 'stripe';
begin
  if staff_id is null or not public.is_allens_lane_staff() then
    raise exception 'Only Allens Lane staff can sell tickets at the box office.';
  end if;
  if p_payment_method not in ('stripe', 'cash', 'check', 'card_other', 'comp') then
    raise exception 'Choose how the customer paid.';
  end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address or leave it blank.';
  end if;
  if p_payment_method = 'stripe' and v_email is null then
    raise exception 'Card payments through Stripe need the customer''s email for the receipt.';
  end if;
  if not exists (
    select 1 from public.catalog_sessions s
    join public.catalog_items i on i.id = s.catalog_item_id
    where s.id = p_session_id and i.item_type = 'event'
  ) then
    raise exception 'That event date was not found.';
  end if;

  if v_email is not null then
    select u.id into linked_account from auth.users u where lower(u.email) = v_email limit 1;
  end if;

  create temporary table if not exists box_office_tmp (
    ticket_type_id uuid, quantity integer, price_cents integer, capacity integer
  ) on commit drop;
  delete from box_office_tmp;
  insert into box_office_tmp select * from public.box_office_lines(p_session_id, p_items);

  for line in select * from box_office_tmp loop
    if line.capacity is not null and line.capacity < line.quantity then
      raise exception 'Only % ticket(s) of one of those types are left.', line.capacity;
    end if;
    total := total + line.price_cents * line.quantity;
  end loop;
  if p_payment_method = 'comp' then total := 0; end if;
  if p_payment_method = 'stripe' and total < 50 then
    raise exception 'Stripe card payments must be at least $0.50. Use comp for free tickets.';
  end if;

  insert into public.ticket_orders (
    account_id, event_session_id, status, total_cents, sales_channel,
    payment_method, buyer_name, buyer_email, sold_by, staff_note
  ) values (
    linked_account, p_session_id,
    case when is_paid then 'paid' else 'pending_payment' end,
    total, 'box_office', p_payment_method, v_name, v_email, staff_id,
    nullif(left(trim(coalesce(p_note, '')), 1000), '')
  ) returning id into order_id;

  for line in select * from box_office_tmp loop
    insert into public.tickets (ticket_order_id, ticket_type_id, status)
    select order_id, line.ticket_type_id, case when is_paid then 'issued' else 'reserved' end
    from generate_series(1, line.quantity);
    if is_paid then
      update public.ticket_types
      set capacity = capacity - line.quantity, updated_at = now()
      where id = line.ticket_type_id and capacity is not null;
    end if;
  end loop;

  return order_id;
end;
$$;

revoke all on function public.create_box_office_order(uuid, jsonb, text, text, text, text) from public, anon;
grant execute on function public.create_box_office_order(uuid, jsonb, text, text, text, text) to authenticated;

-- 5. Void a box office sale paid outside Stripe (the money is returned by
-- hand). Releases the seats. Stripe orders use the normal refund instead.
create or replace function public.void_box_office_order(p_order_id uuid, p_note text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  order_row public.ticket_orders%rowtype;
  tier record;
begin
  if auth.uid() is null or not public.is_allens_lane_staff() then
    raise exception 'Only Allens Lane staff can void box office sales.';
  end if;
  select * into order_row from public.ticket_orders where id = p_order_id for update;
  if not found or order_row.sales_channel <> 'box_office' or order_row.status <> 'paid'
    or order_row.payment_method = 'stripe' then
    return 'not_voidable';
  end if;
  if exists (select 1 from public.tickets where ticket_order_id = p_order_id and status = 'checked_in') then
    return 'checked_in';
  end if;
  if exists (select 1 from public.tickets where ticket_order_id = p_order_id and status = 'exchanged') then
    return 'exchanged';
  end if;
  for tier in
    select ticket_type_id, count(*)::integer as quantity
    from public.tickets where ticket_order_id = p_order_id and status = 'issued'
    group by ticket_type_id
  loop
    update public.ticket_types set capacity = capacity + tier.quantity, updated_at = now()
    where id = tier.ticket_type_id and capacity is not null;
  end loop;
  update public.tickets set status = 'refunded' where ticket_order_id = p_order_id and status = 'issued';
  update public.ticket_orders
  set status = 'refunded',
      staff_note = coalesce(nullif(left(trim(coalesce(p_note, '')), 1000), ''), staff_note),
      updated_at = now()
  where id = p_order_id;
  return 'voided';
end;
$$;

revoke all on function public.void_box_office_order(uuid, text) from public, anon;
grant execute on function public.void_box_office_order(uuid, text) to authenticated;

-- 6. Exchange issued tickets for another ticket type (another date, event or
-- tier). All tickets must come from one paid order. Returns the exchange id,
-- the new order id and the price difference.
create or replace function public.exchange_tickets(
  p_ticket_ids uuid[],
  p_new_ticket_type_id uuid,
  p_settlement text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  staff_id uuid := auth.uid();
  from_order public.ticket_orders%rowtype;
  new_type public.ticket_types%rowtype;
  v_count integer;
  old_total integer;
  new_total integer;
  difference integer;
  new_order_id uuid;
  new_exchange_id uuid;
  tier record;
  order_ids uuid[];
begin
  if staff_id is null or not public.is_allens_lane_staff() then
    raise exception 'Only Allens Lane staff can exchange tickets.';
  end if;
  if p_ticket_ids is null or cardinality(p_ticket_ids) = 0 then
    raise exception 'Choose at least one ticket to exchange.';
  end if;

  -- Lock the tickets and make sure they are all issued and from one order.
  perform 1 from public.tickets where id = any(p_ticket_ids) for update;
  select array_agg(distinct ticket_order_id), count(*)::integer
  into order_ids, v_count
  from public.tickets where id = any(p_ticket_ids) and status = 'issued';
  if v_count <> cardinality(p_ticket_ids) then
    raise exception 'Only issued tickets that have not been checked in can be exchanged.';
  end if;
  if cardinality(order_ids) <> 1 then
    raise exception 'Exchange tickets from one order at a time.';
  end if;

  select * into from_order from public.ticket_orders where id = order_ids[1] for update;
  if from_order.status <> 'paid' then
    raise exception 'Only tickets on a paid order can be exchanged.';
  end if;

  select * into new_type from public.ticket_types where id = p_new_ticket_type_id and is_active for update;
  if not found then raise exception 'Choose a ticket type that is on sale.'; end if;
  if not exists (
    select 1 from public.catalog_sessions s
    join public.catalog_items i on i.id = s.catalog_item_id
    where s.id = new_type.event_session_id and i.item_type = 'event'
  ) then
    raise exception 'Choose a ticket type for an event.';
  end if;
  if exists (
    select 1 from public.tickets where id = any(p_ticket_ids) and ticket_type_id = new_type.id
  ) then
    raise exception 'Those tickets are already for that ticket type.';
  end if;

  -- What the customer originally paid for these tickets, at list price. A
  -- comp or a discounted order is counted by what was actually charged.
  select coalesce(sum(tt.price_cents), 0)::integer into old_total
  from public.tickets t join public.ticket_types tt on tt.id = t.ticket_type_id
  where t.id = any(p_ticket_ids);
  if from_order.payment_method = 'comp' then
    old_total := 0;
  end if;
  new_total := new_type.price_cents * v_count;
  difference := new_total - old_total;

  if difference > 0 and p_settlement not in ('cash', 'check', 'card_other', 'waived') then
    raise exception 'The new tickets cost more. Choose how the difference was paid, or waive it.';
  end if;
  if difference < 0 and p_settlement not in ('none', 'stripe_refund') then
    raise exception 'The new tickets cost less. Choose whether to refund the difference.';
  end if;
  if difference < 0 and p_settlement = 'stripe_refund' and from_order.stripe_payment_intent_id is null then
    raise exception 'This order was not paid through Stripe, so the difference must be returned by hand.';
  end if;
  if difference = 0 then
    p_settlement := 'none';
  end if;

  -- Release the old seats.
  for tier in
    select ticket_type_id, count(*)::integer as quantity
    from public.tickets where id = any(p_ticket_ids)
    group by ticket_type_id
  loop
    update public.ticket_types set capacity = capacity + tier.quantity, updated_at = now()
    where id = tier.ticket_type_id and capacity is not null;
  end loop;

  -- Take the new seats (re-read in case the new type was one of the old ones).
  select * into new_type from public.ticket_types where id = p_new_ticket_type_id;
  if new_type.capacity is not null and new_type.capacity < v_count then
    raise exception 'Only % ticket(s) of that type are left.', new_type.capacity;
  end if;
  update public.ticket_types set capacity = capacity - v_count, updated_at = now()
  where id = new_type.id and capacity is not null;

  insert into public.ticket_orders (
    account_id, event_session_id, status, total_cents, sales_channel, payment_method,
    buyer_name, buyer_email, sold_by, staff_note, exchanged_from_order_id
  ) values (
    from_order.account_id, new_type.event_session_id, 'paid', greatest(difference, 0),
    'exchange',
    case when difference > 0 then p_settlement else 'none' end,
    from_order.buyer_name, from_order.buyer_email, staff_id,
    nullif(left(trim(coalesce(p_note, '')), 1000), ''), from_order.id
  ) returning id into new_order_id;

  insert into public.tickets (ticket_order_id, ticket_type_id, status)
  select new_order_id, new_type.id, 'issued' from generate_series(1, v_count);

  insert into public.ticket_exchanges (
    from_order_id, to_order_id, ticket_count, price_difference_cents,
    settlement, staff_note, exchanged_by
  ) values (
    from_order.id, new_order_id, v_count, difference, p_settlement,
    nullif(left(trim(coalesce(p_note, '')), 1000), ''), staff_id
  ) returning id into new_exchange_id;

  update public.tickets set status = 'exchanged', exchange_id = new_exchange_id
  where id = any(p_ticket_ids);

  return jsonb_build_object(
    'exchange_id', new_exchange_id,
    'order_id', new_order_id,
    'difference_cents', difference,
    'settlement', p_settlement
  );
end;
$$;

revoke all on function public.exchange_tickets(uuid[], uuid, text, text) from public, anon;
grant execute on function public.exchange_tickets(uuid[], uuid, text, text) to authenticated;

-- 7. A full refund of an order is not allowed once some of its tickets were
-- exchanged, because the new tickets would stay valid.
create or replace function public.finalize_ticket_order_refund(p_ticket_order_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  order_row public.ticket_orders%rowtype;
  tier record;
begin
  select * into order_row
  from public.ticket_orders
  where id = p_ticket_order_id
    and status in ('paid', 'refund_pending')
  for update;
  if not found then return 'not_refundable'; end if;

  if exists (
    select 1 from public.tickets
    where ticket_order_id = order_row.id and status = 'checked_in'
  ) then return 'checked_in'; end if;

  if order_row.status = 'paid' and exists (
    select 1 from public.tickets
    where ticket_order_id = order_row.id and status = 'exchanged'
  ) then return 'exchanged'; end if;

  for tier in
    select ticket_type_id, count(*)::integer as quantity
    from public.tickets
    where ticket_order_id = order_row.id and status in ('issued', 'cancelled')
    group by ticket_type_id
  loop
    update public.ticket_types
    set capacity = capacity + tier.quantity, updated_at = now()
    where id = tier.ticket_type_id and capacity is not null;
  end loop;

  update public.tickets
  set status = 'refunded'
  where ticket_order_id = order_row.id and status in ('issued', 'cancelled');
  update public.ticket_orders
  set status = 'refunded', updated_at = now()
  where id = order_row.id;
  return 'refunded';
end;
$$;

revoke all on function public.finalize_ticket_order_refund(uuid) from public, anon, authenticated;

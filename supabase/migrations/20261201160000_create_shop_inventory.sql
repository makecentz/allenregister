-- Shop inventory: stock history, shipments and low-stock alerts for the
-- physical items in the shop (catalog_items with item_type = 'product').
--
-- catalog_items.inventory_quantity stays the one on-hand number. Every change
-- to it is written to inventory_movements by a trigger, so the history is
-- complete whether the change came from a sale, a shipment, a refund or a
-- staff correction. A product whose quantity is null is not stock-tracked.
--
-- Run after 20261201150000_import_membership_levels.sql.

-- 1. Low-stock alert level per product.
alter table public.catalog_items
  add column if not exists low_stock_threshold integer not null default 5
    check (low_stock_threshold >= 0);

-- 2. Shipments received from suppliers.
create table public.inventory_shipments (
  id uuid primary key default gen_random_uuid(),
  supplier text check (supplier is null or char_length(supplier) <= 200),
  reference text check (reference is null or char_length(reference) <= 200),
  received_on date not null default ((now() at time zone 'America/New_York')::date),
  note text check (note is null or char_length(note) <= 1000),
  received_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index inventory_shipments_received_idx on public.inventory_shipments (received_on desc, created_at desc);

-- 3. Stock movement history.
create table public.inventory_movements (
  id bigint generated always as identity primary key,
  catalog_item_id uuid not null references public.catalog_items(id) on delete cascade,
  quantity_change integer not null,
  quantity_after integer,
  reason text not null check (reason in (
    'initial_count', 'shipment_received', 'sale', 'refund_restock',
    'count_correction', 'damaged_or_lost', 'product_edit', 'tracking_stopped'
  )),
  order_id uuid references public.orders(id) on delete set null,
  shipment_id uuid references public.inventory_shipments(id) on delete set null,
  unit_cost_cents integer check (unit_cost_cents is null or unit_cost_cents >= 0),
  note text,
  actor_id uuid references auth.users(id) on delete set null,
  actor_kind text not null default 'system' check (actor_kind in ('staff', 'system')),
  created_at timestamptz not null default now()
);

create index inventory_movements_item_idx on public.inventory_movements (catalog_item_id, created_at desc);
create index inventory_movements_created_idx on public.inventory_movements (created_at desc);
create index inventory_movements_order_idx on public.inventory_movements (order_id);
create index inventory_movements_shipment_idx on public.inventory_movements (shipment_id);

-- 4. Orders remember when their items went back on the shelf, so a refund
--    can never restock twice.
alter table public.orders
  add column if not exists inventory_restocked_at timestamptz;

-- 5. Staff can read the history; nobody writes it directly.
alter table public.inventory_shipments enable row level security;
alter table public.inventory_movements enable row level security;
revoke all on public.inventory_shipments, public.inventory_movements from anon, authenticated;
grant select on public.inventory_shipments, public.inventory_movements to authenticated;

create policy "Staff can view shipments"
on public.inventory_shipments for select to authenticated
using (public.is_allens_lane_staff());

create policy "Staff can view stock movements"
on public.inventory_movements for select to authenticated
using (public.is_allens_lane_staff());

-- 6. Record every change to a product's on-hand quantity. Functions that
--    change stock say why with transaction-local settings:
--      allens_lane.inventory_reason, .inventory_order, .inventory_shipment,
--      .inventory_note, .inventory_unit_cost
--    A direct edit with no reason (the product form) is a 'product_edit'.
create or replace function public.record_inventory_movement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  who record;
  old_qty integer := case when tg_op = 'UPDATE' then old.inventory_quantity end;
  reason_setting text := nullif(current_setting('allens_lane.inventory_reason', true), '');
  movement_reason text;
begin
  if new.item_type <> 'product' or old_qty is not distinct from new.inventory_quantity then
    return new;
  end if;

  if new.inventory_quantity is null then
    movement_reason := 'tracking_stopped';
  elsif tg_op = 'INSERT' then
    movement_reason := coalesce(reason_setting, 'initial_count');
  else
    movement_reason := coalesce(reason_setting, 'product_edit');
  end if;

  select * into who from public.audit_actor();

  insert into public.inventory_movements (
    catalog_item_id, quantity_change, quantity_after, reason, order_id,
    shipment_id, unit_cost_cents, note, actor_id, actor_kind
  ) values (
    new.id,
    coalesce(new.inventory_quantity, 0) - coalesce(old_qty, 0),
    new.inventory_quantity,
    movement_reason,
    nullif(current_setting('allens_lane.inventory_order', true), '')::uuid,
    nullif(current_setting('allens_lane.inventory_shipment', true), '')::uuid,
    nullif(current_setting('allens_lane.inventory_unit_cost', true), '')::integer,
    nullif(current_setting('allens_lane.inventory_note', true), ''),
    who.actor_id,
    coalesce(who.actor_kind, 'system')
  );
  return new;
end;
$$;

revoke all on function public.record_inventory_movement() from public, anon, authenticated;

create trigger catalog_items_inventory_movement
after insert or update of inventory_quantity on public.catalog_items
for each row execute function public.record_inventory_movement();

create or replace function public.set_inventory_context(
  p_reason text,
  p_order_id uuid default null,
  p_shipment_id uuid default null,
  p_note text default null,
  p_unit_cost_cents integer default null
) returns void
language sql
set search_path = public
as $$
  select
    set_config('allens_lane.inventory_reason', coalesce(p_reason, ''), true),
    set_config('allens_lane.inventory_order', coalesce(p_order_id::text, ''), true),
    set_config('allens_lane.inventory_shipment', coalesce(p_shipment_id::text, ''), true),
    set_config('allens_lane.inventory_note', coalesce(p_note, ''), true),
    set_config('allens_lane.inventory_unit_cost', coalesce(p_unit_cost_cents::text, ''), true);
$$;

revoke all on function public.set_inventory_context(text, uuid, uuid, text, integer) from public, anon, authenticated;

-- 7. Paid shop orders take their items off the shelf (same rules as before,
--    now with the order recorded in the stock history).
create or replace function public.complete_product_order_payment(
  checkout_order_id uuid,
  checkout_session_id text,
  payment_intent_id text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  line_item record;
begin
  if not exists (select 1 from public.orders where id = checkout_order_id and status = 'pending_payment' for update) then
    return 'already_processed';
  end if;

  for line_item in select catalog_item_id, quantity from public.order_items where order_id = checkout_order_id loop
    perform 1 from public.catalog_items
      where id = line_item.catalog_item_id
        and (inventory_quantity is null or inventory_quantity >= line_item.quantity)
      for update;
    if not found then
      update public.orders set status = 'inventory_issue', stripe_checkout_session_id = checkout_session_id, stripe_payment_intent_id = payment_intent_id, updated_at = now() where id = checkout_order_id;
      return 'inventory_issue';
    end if;
  end loop;

  perform public.set_inventory_context('sale', checkout_order_id);
  for line_item in select catalog_item_id, quantity from public.order_items where order_id = checkout_order_id loop
    update public.catalog_items
      set inventory_quantity = inventory_quantity - line_item.quantity,
          updated_at = now()
      where id = line_item.catalog_item_id
        and inventory_quantity is not null
        and inventory_quantity >= line_item.quantity;
  end loop;
  perform public.set_inventory_context(null);

  update public.orders set status = 'paid', stripe_checkout_session_id = checkout_session_id, stripe_payment_intent_id = payment_intent_id, updated_at = now() where id = checkout_order_id;
  return 'paid';
end;
$$;

revoke all on function public.complete_product_order_payment(uuid, text, text) from public, anon, authenticated;

-- 8. Staff receive a shipment: one call adds every line to stock.
--    p_lines is a JSON array of {"item_id": uuid, "quantity": int, "unit_cost_cents": int|null}.
--    A product that was not tracked yet starts tracking at the received amount.
create or replace function public.receive_inventory_shipment(
  p_supplier text,
  p_reference text,
  p_received_on date,
  p_note text,
  p_lines jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  who record;
  shipment uuid;
  line jsonb;
  line_item uuid;
  line_qty integer;
  line_cost integer;
  line_count integer := 0;
begin
  select * into who from public.audit_actor();
  if who.actor_kind is distinct from 'staff' then
    raise exception 'Only staff can receive shipments.';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'Add at least one product to the shipment.';
  end if;

  insert into public.inventory_shipments (supplier, reference, received_on, note, received_by)
  values (
    nullif(btrim(p_supplier), ''),
    nullif(btrim(p_reference), ''),
    coalesce(p_received_on, (now() at time zone 'America/New_York')::date),
    nullif(btrim(p_note), ''),
    who.actor_id
  )
  returning id into shipment;

  for line in select * from jsonb_array_elements(p_lines) loop
    line_item := (line->>'item_id')::uuid;
    line_qty := (line->>'quantity')::integer;
    line_cost := nullif(line->>'unit_cost_cents', '')::integer;
    if line_qty is null or line_qty = 0 then
      continue;
    end if;
    if line_qty < 0 or line_qty > 100000 then
      raise exception 'Received quantities must be between 1 and 100,000.';
    end if;
    if line_cost is not null and line_cost < 0 then
      raise exception 'Unit cost cannot be negative.';
    end if;

    perform public.set_inventory_context('shipment_received', null, shipment, null, line_cost);
    update public.catalog_items
      set inventory_quantity = coalesce(inventory_quantity, 0) + line_qty,
          updated_at = now()
      where id = line_item and item_type = 'product';
    if not found then
      raise exception 'Product % was not found in the shop.', line_item;
    end if;
    line_count := line_count + 1;
  end loop;
  perform public.set_inventory_context(null);

  if line_count = 0 then
    raise exception 'Add at least one product to the shipment.';
  end if;
  return shipment;
end;
$$;

revoke all on function public.receive_inventory_shipment(text, text, date, text, jsonb) from public, anon;
grant execute on function public.receive_inventory_shipment(text, text, date, text, jsonb) to authenticated, service_role;

-- 9. Staff correct the count (after a shelf count, or for damaged or lost
--    items). p_new_quantity is what is physically on the shelf now.
create or replace function public.adjust_inventory(
  p_item_id uuid,
  p_new_quantity integer,
  p_reason text,
  p_note text
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  who record;
begin
  select * into who from public.audit_actor();
  if who.actor_kind is distinct from 'staff' then
    raise exception 'Only staff can adjust stock.';
  end if;
  if p_reason not in ('count_correction', 'damaged_or_lost') then
    raise exception 'Choose why the stock is changing.';
  end if;
  if p_new_quantity is null or p_new_quantity < 0 then
    raise exception 'Stock on hand cannot be below zero.';
  end if;
  if char_length(coalesce(btrim(p_note), '')) < 3 then
    raise exception 'Add a short reason for the adjustment.';
  end if;

  perform public.set_inventory_context(p_reason, null, null, btrim(p_note));
  update public.catalog_items
    set inventory_quantity = p_new_quantity, updated_at = now()
    where id = p_item_id and item_type = 'product';
  if not found then
    raise exception 'Product not found.';
  end if;
  perform public.set_inventory_context(null);
  return p_new_quantity;
end;
$$;

revoke all on function public.adjust_inventory(uuid, integer, text, text) from public, anon;
grant execute on function public.adjust_inventory(uuid, integer, text, text) to authenticated, service_role;

-- 10. Put a refunded order's items back on the shelf. Only orders that took
--     stock (were paid) and are now refunded or being refunded, only once,
--     and only for products that are still stock-tracked.
create or replace function public.restock_refunded_order(p_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  who record;
  order_row public.orders%rowtype;
  line_item record;
  restocked integer := 0;
begin
  select * into who from public.audit_actor();
  if who.actor_kind is distinct from 'staff' then
    raise exception 'Only staff can return items to stock.';
  end if;

  select * into order_row from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;
  if order_row.status not in ('refunded', 'refund_pending') then
    raise exception 'Only refunded orders can be returned to stock.';
  end if;
  if order_row.inventory_restocked_at is not null then
    return 0;
  end if;

  perform public.set_inventory_context('refund_restock', p_order_id);
  for line_item in
    select catalog_item_id, sum(quantity)::integer as quantity
    from public.order_items
    where order_id = p_order_id and item_type = 'product'
    group by catalog_item_id
  loop
    update public.catalog_items
      set inventory_quantity = inventory_quantity + line_item.quantity,
          updated_at = now()
      where id = line_item.catalog_item_id and inventory_quantity is not null;
    if found then
      restocked := restocked + line_item.quantity;
    end if;
  end loop;
  perform public.set_inventory_context(null);

  update public.orders set inventory_restocked_at = now(), updated_at = now() where id = p_order_id;
  return restocked;
end;
$$;

revoke all on function public.restock_refunded_order(uuid) from public, anon;
grant execute on function public.restock_refunded_order(uuid) to authenticated, service_role;

-- 11. Shipments go in the audit log alongside the product quantity changes
--     (catalog_items is already audited).
create trigger audit_inventory_shipments
after insert or update or delete on public.inventory_shipments
for each row execute function public.write_audit_log();

-- 12. Starting point: one history row for each product already being tracked,
--     so the dashboard history begins with today's count.
insert into public.inventory_movements (catalog_item_id, quantity_change, quantity_after, reason, note)
select id, inventory_quantity, inventory_quantity, 'initial_count', 'Stock on hand when inventory tracking started'
from public.catalog_items
where item_type = 'product' and inventory_quantity is not null;

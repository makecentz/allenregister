-- Shop inventory: shipments add stock, sales take it away, refunds can put it
-- back, staff corrections need a reason, and every change is in the history.
insert into catalog_items (id, item_type, status, slug, title, price_cents, inventory_quantity, low_stock_threshold) values
  ('10000000-0000-0000-0000-000000000001', 'product', 'published', 'clay', 'Clay', 3000, 4, 5),
  ('10000000-0000-0000-0000-000000000002', 'product', 'published', 'tote', 'Tote', 1000, null, 5),
  ('10000000-0000-0000-0000-000000000003', 'class', 'published', 'pottery', 'Pottery', 20000, null, 5);
insert into orders (id, account_id, subtotal_cents) values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 9000),
  ('40000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 60000);
insert into order_items (order_id, catalog_item_id, title, item_type, unit_amount_cents, quantity) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Clay', 'product', 3000, 3),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Clay', 'product', 3000, 20);

select tests.eq((select count(*) from inventory_movements where catalog_item_id = '10000000-0000-0000-0000-000000000001' and reason = 'initial_count'),
  1::bigint, 'a new tracked product starts its history with the initial count');
select tests.eq((select count(*) from inventory_movements where catalog_item_id = '10000000-0000-0000-0000-000000000002'),
  0::bigint, 'an untracked product has no history');

-- Families cannot touch stock.
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$select receive_inventory_shipment('x', null, null, null, '[{"item_id":"10000000-0000-0000-0000-000000000001","quantity":50}]')$$,
  'Only staff', 'a family cannot receive a shipment');
select tests.throws($$select adjust_inventory('10000000-0000-0000-0000-000000000001', 99, 'count_correction', 'more please')$$,
  'Only staff', 'a family cannot change the count');
select tests.eq((select count(*) from inventory_movements), 0::bigint, 'a family cannot see stock history');
select tests.throws($$insert into inventory_movements (catalog_item_id, quantity_change, reason) values ('10000000-0000-0000-0000-000000000001', 5, 'sale')$$,
  'permission denied', 'nobody writes stock history directly');
reset role;

-- A staff member receives a shipment of clay and starts tracking totes.
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.throws($$select receive_inventory_shipment('Laguna', null, null, null, '[]')$$,
  'at least one', 'an empty shipment is refused');
select tests.throws($$select receive_inventory_shipment('Laguna', null, null, null, '[{"item_id":"10000000-0000-0000-0000-000000000003","quantity":5}]')$$,
  'not found', 'classes cannot be received as stock');
select tests.throws($$select receive_inventory_shipment('Laguna', null, null, null, '[{"item_id":"10000000-0000-0000-0000-000000000001","quantity":-5}]')$$,
  'between', 'a shipment cannot remove stock');
select receive_inventory_shipment('Laguna Clay', 'INV-1001', '2026-12-01', 'Two boxes', '[
  {"item_id":"10000000-0000-0000-0000-000000000001","quantity":12,"unit_cost_cents":1400},
  {"item_id":"10000000-0000-0000-0000-000000000002","quantity":20},
  {"item_id":"10000000-0000-0000-0000-000000000002","quantity":0}
]');
select tests.eq((select inventory_quantity from catalog_items where slug = 'clay'), 16, 'clay goes from 4 to 16');
select tests.eq((select inventory_quantity from catalog_items where slug = 'tote'), 20, 'totes start tracking at 20');
select tests.eq((select count(*) from inventory_movements where reason = 'shipment_received' and shipment_id is not null), 2::bigint,
  'each received line is in the history with its shipment');
select tests.eq((select row(quantity_change, quantity_after, unit_cost_cents, actor_id)::text from inventory_movements where reason = 'shipment_received' and catalog_item_id = '10000000-0000-0000-0000-000000000001'),
  row(12, 16, 1400, '00000000-0000-0000-0000-0000000000cf'::uuid)::text, 'the history shows the change, new count, cost and who received it');
select tests.eq((select received_by from inventory_shipments), '00000000-0000-0000-0000-0000000000cf'::uuid, 'the shipment records who received it');
reset role;
select tests.eq((select count(*) from audit_log where table_name = 'inventory_shipments'), 1::bigint, 'the shipment is in the audit log');
select tests.eq((select count(*) from audit_log where table_name = 'catalog_items' and action = 'update' and actor_kind = 'staff' and changes ? 'inventory_quantity'), 2::bigint,
  'the stock changes are in the audit log');

-- A paid order takes stock off the shelf.
select tests.service_role();
select tests.eq(complete_product_order_payment('40000000-0000-0000-0000-000000000001', 'cs_1', 'pi_1'), 'paid', 'the first order is paid');
select tests.eq((select inventory_quantity from catalog_items where slug = 'clay'), 13, 'three bags of clay leave the shelf');
select tests.eq((select row(quantity_change, reason, order_id, actor_kind)::text from inventory_movements order by id desc limit 1),
  row(-3, 'sale', '40000000-0000-0000-0000-000000000001'::uuid, 'system')::text, 'the sale is in the history with its order');
select tests.eq(complete_product_order_payment('40000000-0000-0000-0000-000000000001', 'cs_1', 'pi_1'), 'already_processed', 'a repeated webhook does nothing');
select tests.eq((select inventory_quantity from catalog_items where slug = 'clay'), 13, 'a repeated webhook does not take stock twice');
select tests.eq(complete_product_order_payment('40000000-0000-0000-0000-000000000002', 'cs_2', 'pi_2'), 'inventory_issue', 'an order larger than the stock is flagged');
select tests.eq((select inventory_quantity from catalog_items where slug = 'clay'), 13, 'a flagged order takes nothing');
reset role;

-- Staff refund the first order and return the clay to stock.
update orders set status = 'refunded' where id = '40000000-0000-0000-0000-000000000001';
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.throws($$select restock_refunded_order('40000000-0000-0000-0000-000000000002')$$,
  'Only refunded', 'an order that was not refunded cannot be restocked');
select tests.eq(restock_refunded_order('40000000-0000-0000-0000-000000000001'), 3, 'three bags go back');
select tests.eq((select inventory_quantity from catalog_items where slug = 'clay'), 16, 'clay is back to 16');
select tests.eq(restock_refunded_order('40000000-0000-0000-0000-000000000001'), 0, 'an order can only be restocked once');
select tests.eq((select inventory_quantity from catalog_items where slug = 'clay'), 16, 'restocking twice changes nothing');

-- Shelf counts and damage.
select tests.throws($$select adjust_inventory('10000000-0000-0000-0000-000000000001', 14, 'count_correction', '')$$,
  'reason', 'an adjustment needs a reason');
select tests.throws($$select adjust_inventory('10000000-0000-0000-0000-000000000001', -1, 'count_correction', 'Shelf count')$$,
  'below zero', 'stock cannot go below zero');
select tests.throws($$select adjust_inventory('10000000-0000-0000-0000-000000000001', 1, 'sale', 'Fake sale')$$,
  'Choose why', 'staff cannot fake a sale');
select adjust_inventory('10000000-0000-0000-0000-000000000001', 14, 'damaged_or_lost', 'Two bags split open');
select tests.eq((select row(quantity_change, quantity_after, reason, note)::text from inventory_movements order by id desc limit 1),
  row(-2, 14, 'damaged_or_lost', 'Two bags split open')::text, 'the damage is recorded with its note');

-- Editing a product directly is still recorded.
update catalog_items set inventory_quantity = 15 where slug = 'clay';
select tests.eq((select reason from inventory_movements order by id desc limit 1), 'product_edit', 'a direct edit is recorded as a product edit');
update catalog_items set price_cents = 3200 where slug = 'clay';
select tests.eq((select count(*) from inventory_movements where catalog_item_id = '10000000-0000-0000-0000-000000000001'), 6::bigint,
  'a price change adds no stock history');
select tests.eq((select count(*) from inventory_movements where order_id is not null), 2::bigint, 'staff see the sale and restock rows');
reset role;

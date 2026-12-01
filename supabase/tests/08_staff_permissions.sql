-- Admin roles and permissions: only the super user hands out access, each
-- admin can do only what they were granted, and every change is logged.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'receiver@example.test'),
  ('00000000-0000-0000-0000-0000000000e2', 'shopkeeper@example.test');
insert into catalog_items (id, item_type, status, slug, title, price_cents, inventory_quantity, low_stock_threshold) values
  ('10000000-0000-0000-0000-000000000001', 'product', 'published', 'clay', 'Clay', 3000, 4, 5),
  ('10000000-0000-0000-0000-000000000003', 'class', 'published', 'pottery', 'Pottery', 20000, null, 5);
truncate audit_log;

-- Only the super user can hand out access.
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.throws($$select set_staff_access('00000000-0000-0000-0000-0000000000e1', 'admin', array['inventory_receive'])$$,
  'Only the super user', 'an admin cannot make someone an admin');
select tests.throws($$select set_staff_access('00000000-0000-0000-0000-0000000000cf', 'super_admin', null)$$,
  'Only the super user', 'an admin cannot make themselves the super user');
select tests.throws($$insert into staff_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000e1', 'super_admin')$$,
  'permission denied', 'nobody writes roles directly');
select tests.throws($$insert into staff_permissions (user_id, permission) values ('00000000-0000-0000-0000-0000000000cf', 'audit_log')$$,
  'permission denied', 'nobody writes permissions directly');
select tests.eq((select count(*) from staff_permissions where user_id <> '00000000-0000-0000-0000-0000000000cf'), 0::bigint,
  'an admin sees only their own permissions');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$select set_staff_access('00000000-0000-0000-0000-00000000000a', 'super_admin', null)$$,
  'Only the super user', 'a family cannot give themselves access');
reset role;

-- The super user makes a receiving clerk and a shopkeeper.
select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
select tests.throws($$select set_staff_access('00000000-0000-0000-0000-0000000000e1', 'admin', array['launch_rockets'])$$,
  'Unknown permission', 'made-up permissions are refused');
select tests.throws($$select set_staff_access('00000000-0000-0000-0000-0000000000ad', 'admin', array['orders'])$$,
  'your own super user', 'the super user cannot demote themselves');
select tests.throws($$select remove_staff_access('00000000-0000-0000-0000-0000000000ad')$$,
  'your own super user', 'the super user cannot remove themselves');
select set_staff_access('00000000-0000-0000-0000-0000000000e1', 'admin', array['inventory_receive']);
select set_staff_access('00000000-0000-0000-0000-0000000000e2', 'admin', array['products', 'orders', 'orders']);
select tests.eq((select count(*) from staff_permissions where user_id = '00000000-0000-0000-0000-0000000000e2'), 2::bigint,
  'the super user sees every admin''s permissions');
select tests.eq((select count(*) from staff_roles), 4::bigint, 'the super user sees every staff role');
reset role;

select tests.eq((select role from staff_roles where user_id = '00000000-0000-0000-0000-0000000000e1'), 'admin', 'the clerk is an admin');
select tests.eq((select granted_by from staff_permissions where user_id = '00000000-0000-0000-0000-0000000000e1'),
  '00000000-0000-0000-0000-0000000000ad'::uuid, 'each grant records who gave it');
select tests.eq((select count(*) from audit_log where table_name = 'staff_permissions' and action = 'insert'
  and actor_id = '00000000-0000-0000-0000-0000000000ad'), 3::bigint, 'each new permission is in the audit log under the super user');
select tests.eq((select count(*) from audit_log where table_name = 'staff_roles' and action = 'insert'), 2::bigint,
  'each new admin is in the audit log');

-- The clerk can receive a shipment and nothing else.
select tests.login('00000000-0000-0000-0000-0000000000e1');
set role authenticated;
select receive_inventory_shipment('Laguna Clay', 'INV-9', null, null, '[{"item_id":"10000000-0000-0000-0000-000000000001","quantity":10}]');
select tests.throws($$select adjust_inventory('10000000-0000-0000-0000-000000000001', 99, 'count_correction', 'recount')$$,
  'Adjust stock permission', 'the clerk cannot adjust stock');
update catalog_items set price_cents = 1 where slug = 'clay';
select tests.throws($$insert into promo_codes (code, discount_type, percent_off) values ('FREE', 'percent', 100)$$,
  'row-level security', 'the clerk cannot create promo codes');
select tests.throws($$select create_box_office_order('00000000-0000-0000-0000-000000000000', '[]', 'cash', null, null, null)$$,
  'Only Allens Lane staff', 'the clerk cannot sell at the box office');
select tests.throws($$select set_staff_access('00000000-0000-0000-0000-0000000000e1', 'super_admin', null)$$,
  'Only the super user', 'the clerk cannot raise their own access');
reset role;
select tests.eq((select inventory_quantity from catalog_items where slug = 'clay'), 14, 'the shipment was received');
select tests.eq((select price_cents from catalog_items where slug = 'clay'), 3000, 'the clerk could not change the price');

-- The shopkeeper can edit products but not classes, and not stock counts.
select tests.login('00000000-0000-0000-0000-0000000000e2');
set role authenticated;
update catalog_items set price_cents = 3200 where slug = 'clay';
update catalog_items set price_cents = 1 where slug = 'pottery';
select tests.throws($$update catalog_items set inventory_quantity = 500 where slug = 'clay'$$,
  'Adjust stock permission', 'a product editor cannot change the stock count directly');
select tests.throws($$select receive_inventory_shipment('x', null, null, null, '[{"item_id":"10000000-0000-0000-0000-000000000001","quantity":1}]')$$,
  'Receive shipments permission', 'the shopkeeper cannot receive shipments');
reset role;
select tests.eq((select price_cents from catalog_items where slug = 'clay'), 3200, 'the shopkeeper changed the product price');
select tests.eq((select price_cents from catalog_items where slug = 'pottery'), 20000, 'the shopkeeper could not change a class');

-- Without the audit log permission the log is hidden; granting it shows it.
select tests.login('00000000-0000-0000-0000-0000000000e2');
set role authenticated;
select tests.eq((select count(*) from audit_log), 0::bigint, 'the audit log is hidden without the permission');
reset role;
select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
select set_staff_access('00000000-0000-0000-0000-0000000000e2', 'admin', array['products', 'audit_log']);
reset role;
select tests.eq((select array_agg(permission order by permission) from staff_permissions where user_id = '00000000-0000-0000-0000-0000000000e2'),
  array['audit_log', 'products'], 'changing permissions replaces the old set');
select tests.eq((select count(*) from audit_log where table_name = 'staff_permissions' and action = 'delete'
  and changes->>'permission' = 'orders'), 1::bigint, 'a removed permission is in the audit log');
select tests.login('00000000-0000-0000-0000-0000000000e2');
set role authenticated;
select tests.eq((select count(*) > 0 from audit_log), true, 'the audit log shows once granted');
reset role;

-- Promoting to super user clears separate grants; removing access removes all.
select tests.login('00000000-0000-0000-0000-0000000000ad');
set role authenticated;
select set_staff_access('00000000-0000-0000-0000-0000000000e2', 'super_admin', array['products']);
select tests.eq((select count(*) from staff_permissions where user_id = '00000000-0000-0000-0000-0000000000e2'), 0::bigint,
  'a super user needs no separate grants');
select remove_staff_access('00000000-0000-0000-0000-0000000000e1');
reset role;
select tests.eq((select count(*) from staff_roles where user_id = '00000000-0000-0000-0000-0000000000e1'), 0::bigint, 'the clerk no longer has access');
select tests.eq((select count(*) from staff_permissions where user_id = '00000000-0000-0000-0000-0000000000e1'), 0::bigint, 'the clerk''s permissions are gone');
select tests.eq((select count(*) from audit_log where table_name = 'staff_roles' and action = 'delete'
  and record_id = '00000000-0000-0000-0000-0000000000e1'), 1::bigint, 'removing an admin is in the audit log');
select tests.login('00000000-0000-0000-0000-0000000000e1');
set role authenticated;
select tests.throws($$select receive_inventory_shipment('x', null, null, null, '[{"item_id":"10000000-0000-0000-0000-000000000001","quantity":1}]')$$,
  'Only staff', 'a removed admin cannot receive shipments');
reset role;

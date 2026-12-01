# Shop inventory

Stock tracking for the physical items in the shop (catalog items of type
`product`). Classes, camps, events, memberships and gift certificates are not
stock-tracked.

## Setup

Run `supabase/migrations/20261201160000_create_shop_inventory.sql` in the
Supabase SQL editor after `20261201150000_import_membership_levels.sql`. It
records today's count for every product that already has a quantity, so the
history starts from the imported numbers.

## How staff use it

- **Admin → Inventory** (`/admin/inventory`): stock on hand, low-stock and
  out-of-stock flags, units sold in the last 30 days, recent shipments and the
  full stock history. Filter to "Needs restocking" to see what to reorder.
- **Receive shipment** (`/admin/inventory/receive`): enter the supplier,
  packing slip number and how many of each product arrived. The amounts are
  added to what is on the shelf. An untracked product starts tracking.
- **Product page** (`/admin/inventory/<id>`): correct the count after a shelf
  count or for damaged/lost items (a note is required), set the low-stock alert
  level, turn tracking on or off, and see that product's history.
- **Sales**: when an online shop order is paid, the items come off the shelf
  automatically. An order bigger than the stock is marked `inventory_issue`.
- **Refunds**: refunding a shop order from Admin → Orders returns its items to
  stock (a checkbox, on by default). A refunded order that was not restocked
  has a "Return items to stock" button. An order can only be restocked once.

The product edit form no longer changes the stock number for an existing
product, so an old open form cannot overwrite sales or shipments.

## Records

- `catalog_items.inventory_quantity`: the on-hand number (null = not tracked).
- `catalog_items.low_stock_threshold`: low-stock alert level (default 5).
- `inventory_movements`: one row per change, with reason, order or shipment,
  unit cost, note and who did it. Written only by a database trigger.
- `inventory_shipments`: each received shipment (also in the audit log).
- Changes to `inventory_quantity` also appear in the audit log under Catalog.

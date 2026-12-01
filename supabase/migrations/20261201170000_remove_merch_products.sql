-- Take the two green sweatshirts and the tote bag out of the shop.
-- They are archived rather than deleted so any past orders that include them
-- still show correctly. Staff can bring one back by setting it to Published
-- under Admin -> Shop. Run after 20261201160000_create_shop_inventory.sql.
update public.catalog_items
set status = 'archived', published_at = null, updated_at = now()
where item_type = 'product'
  and slug in (
    'green-allens-lane-sweatshirt-sleeve-logo',
    'green-allens-lane-sweatshirt-front-logo',
    'allens-lane-tote-bag'
  );

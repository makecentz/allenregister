-- Shop products from the old Allens Lane storefront (canvas.allenslane.org/shop).
-- Inventory counts are as of 2026-11-30. Re-running keeps any staff edits to
-- price, stock, text or images and only fills in products that are missing.
insert into public.catalog_items (
  item_type, status, slug, title, short_description, audience, price_cents,
  inventory_quantity, image_path, sort_order, requires_registration, metadata, published_at
)
values
  ('product', 'published', 'reclaimed-clay', 'Reclaimed Clay', 'Recycled studio clay, ready to use. Pick up at Allens Lane.', 'Supplies', 2000, 17, null, 10, false,
    '{"sku": "recycle reclaim clay", "fulfillment": "pickup", "taxable": true, "source_provider": "artcentercanvas", "source_item_id": "97"}', now()),
  ('product', 'published', 'clay-308-112-266-182', 'Clay: 308, 112, 266, 182', 'Studio clay bodies 308, 112, 266 and 182. Pick up at Allens Lane.', 'Supplies', 3000, 32, null, 20, false,
    '{"sku": "308, 112, 266, 182", "material": "Clay bodies 308, 112, 266, 182", "fulfillment": "pickup", "taxable": true, "source_provider": "artcentercanvas", "source_item_id": "240"}', now()),
  ('product', 'published', 'porcelain-213', 'Porcelain 213', 'Porcelain 213 clay. Pick up at Allens Lane.', 'Supplies', 3500, 23, null, 30, false,
    '{"sku": "Porcelain 213", "material": "Porcelain", "fulfillment": "pickup", "taxable": true, "source_provider": "artcentercanvas", "source_item_id": "242"}', now())
on conflict (slug) do nothing;

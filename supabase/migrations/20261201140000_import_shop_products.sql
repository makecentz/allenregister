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
    '{"sku": "Porcelain 213", "material": "Porcelain", "fulfillment": "pickup", "taxable": true, "source_provider": "artcentercanvas", "source_item_id": "242"}', now()),
  ('product', 'published', 'green-allens-lane-sweatshirt-sleeve-logo', 'Green Allens Lane Sweatshirt (Sleeve Logo)', 'Green crewneck sweatshirt with the Allens Lane Art Center logo on the sleeve.', 'Merchandise', 5000, 20,
    'https://alnimages.artcentercanvas.com/library/ALAC-sweatshirtsv_1.png', 40, false,
    '{"sku": "ALAC-sweatshirtsv", "material": "Green crewneck, logo on sleeve", "fulfillment": "pickup", "taxable": true, "source_provider": "artcentercanvas", "source_item_id": "287"}', now()),
  ('product', 'published', 'green-allens-lane-sweatshirt-front-logo', 'Green Allens Lane Sweatshirt (Front Logo)', 'Green crewneck sweatshirt with the Allens Lane Art Center logo on the front.', 'Merchandise', 5000, 20,
    'https://alnimages.artcentercanvas.com/library/ALAC-sweatshirtfv_1.png', 50, false,
    '{"sku": "ALAC-sweatshirtfv", "material": "Green crewneck, logo on front", "fulfillment": "pickup", "taxable": true, "source_provider": "artcentercanvas", "source_item_id": "288"}', now()),
  ('product', 'published', 'allens-lane-tote-bag', 'Allens Lane Tote Bag', 'Allens Lane Art Center tote bag.', 'Merchandise', 1000, 20,
    'https://alnimages.artcentercanvas.com/library/ALAC-tote%20bag_1.png', 60, false,
    '{"sku": "ALAC-tote bag", "fulfillment": "pickup", "taxable": true, "source_provider": "artcentercanvas", "source_item_id": "289"}', now())
on conflict (slug) do nothing;

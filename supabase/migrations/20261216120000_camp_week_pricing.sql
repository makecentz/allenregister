-- Summer camp rates: every camp week is $450 tuition, with optional
-- aftercare at $100 per week. Updates the existing (not archived) camp weeks
-- and any unpaid draft camp registrations so families see the new price.
-- Weeks already in checkout or paid keep the price they were charged.
update public.catalog_items
set price_cents = 45000,
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('aftercare_price_cents', 10000),
    updated_at = now()
where item_type = 'camp' and status <> 'archived';

update public.registrations r
set price_cents = 45000 + case when r.aftercare then 10000 else 0 end,
    updated_at = now()
from public.catalog_items c
where c.id = r.catalog_item_id
  and c.item_type = 'camp'
  and c.status <> 'archived'
  and r.status = 'draft';

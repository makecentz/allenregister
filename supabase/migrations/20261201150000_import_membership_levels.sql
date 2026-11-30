-- All five membership levels from the old Allens Lane site
-- (canvas.allenslane.org/memberships), with their photos and full descriptions.
-- Existing photos set by staff are kept.
insert into public.catalog_items (
  item_type, status, slug, title, short_description, description, audience,
  price_cents, image_path, sort_order, requires_registration, metadata, published_at
)
values
  ('membership', 'published', 'the-maker-membership', 'The Maker',
    'One adult, for one full year.',
    'For the individual who chooses artistic experiences for themselves, or who believes in paying it forward for another maker in the community. This individual membership applies to one single adult and lasts one full year from purchase.',
    'Individual', 5500, 'https://alnimages.artcentercanvas.com/library/system_MCAT_1.jpg', 10, false,
    '{"source_provider": "artcentercanvas", "source_category_id": "1"}', now()),
  ('membership', 'published', 'the-collective-membership', 'The Collective',
    'Two adults and up to five children in one household.',
    'For the artistic families who enjoy arts experiences together, or for someone who believes in the good of the creative collective and its benefits on our community. A family membership covers two adults and up to five children in a household and lasts for one full calendar year from purchase.',
    'Family', 9500, 'https://alnimages.artcentercanvas.com/library/system_MCAT_2.jpg', 20, false,
    '{"source_provider": "artcentercanvas", "source_category_id": "2"}', now()),
  ('membership', 'published', 'the-curator-membership', 'The Curator',
    'Extra support for the Center. Covers everyone in your household.',
    'For those interested in curating a strong future for the Allens Lane Art Center. The Curator Membership provides extra support to advance our work and fosters a strong creative community here at the Center and throughout the Northwest. This annual membership applies to all in a household.',
    'Household', 25000, 'https://alnimages.artcentercanvas.com/library/system_MCAT_3.jpg', 30, false,
    '{"source_provider": "artcentercanvas", "source_category_id": "3"}', now()),
  ('membership', 'published', 'the-innovator-membership', 'The Innovator',
    'Crucial support for programming. Covers everyone in your household.',
    'Innovate with excellence for the Allens Lane Art Center! Your Innovator Membership provides crucial support for our programming, sustainability, and for new and exciting artistic endeavors ahead. This annual membership applies to all in a household.',
    'Household', 50000, 'https://alnimages.artcentercanvas.com/library/system_MCAT_4.jpg', 40, false,
    '{"source_provider": "artcentercanvas", "source_category_id": "4"}', now()),
  ('membership', 'published', 'the-visionaries-membership', 'The Visionaries',
    'Generous support for equitable arts access. Covers everyone in your household.',
    'Envision a roadmap for success at the Allens Lane Art Center! Your Visionary Membership will provide generous support for our programming and equitable arts access for our community. Thank you! This annual membership applies to all in a household.',
    'Household', 100000, 'https://alnimages.artcentercanvas.com/library/system_MCAT_5.jpg', 50, false,
    '{"source_provider": "artcentercanvas", "source_category_id": "5"}', now())
on conflict (slug) do update set
  description = excluded.description,
  short_description = excluded.short_description,
  image_path = coalesce(public.catalog_items.image_path, excluded.image_path),
  sort_order = excluded.sort_order,
  metadata = public.catalog_items.metadata || excluded.metadata,
  updated_at = now();

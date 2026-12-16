-- The camp page's big heading and the line under it, edited with each camp
-- year. The 2027 year keeps what the page shows today, image included.
alter table public.camp_seasons
  add column page_title text check (char_length(coalesce(page_title, '')) <= 200),
  add column page_subtitle text check (char_length(coalesce(page_subtitle, '')) <= 1000);

update public.camp_seasons s
set page_title = coalesce(s.page_title, 'Make summer more creative.'),
    page_subtitle = coalesce(s.page_subtitle,
      'Allens Lane Summer Art Camp is a creative experience for campers ages 5–12, with fresh workshops, mediums, and themes each week.'),
    image_path = coalesce(
      s.image_path,
      (select c.image_path from public.catalog_items c
        where c.camp_season_id = s.id and c.status = 'published' and c.image_path is not null
        order by c.starts_on nulls last limit 1),
      'https://alnimages.artcentercanvas.com/library/system/27W-ADT-0001_631_1_57479.jpeg'),
    updated_at = now();

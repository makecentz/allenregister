-- Camp years: one record per summer (e.g. "Summer Camp 2027") holding the
-- details shown on the public camp page, with that summer's weeks under it.
create table public.camp_seasons (
  id uuid primary key default gen_random_uuid(),
  year integer not null unique check (year between 2000 and 2100),
  title text not null check (char_length(title) between 1 and 200),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  short_description text check (char_length(coalesce(short_description, '')) <= 1000),
  description text check (char_length(coalesce(description, '')) <= 10000),
  image_path text check (char_length(coalesce(image_path, '')) <= 1000),
  location text check (char_length(coalesce(location, '')) <= 200),
  camp_day_text text check (char_length(coalesce(camp_day_text, '')) <= 100),
  beforecare_text text check (char_length(coalesce(beforecare_text, '')) <= 100),
  aftercare_text text check (char_length(coalesce(aftercare_text, '')) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.camp_seasons enable row level security;
revoke all on table public.camp_seasons from anon, authenticated;
grant select on table public.camp_seasons to anon, authenticated;
grant insert, update, delete on table public.camp_seasons to authenticated;

create policy "Anyone can view published camp years"
on public.camp_seasons for select to anon, authenticated
using (status = 'published');
create policy "Staff can view camp years"
on public.camp_seasons for select to authenticated
using (public.is_allens_lane_staff());
create policy "Permitted staff can add camp years"
on public.camp_seasons for insert to authenticated
with check (public.has_staff_permission('catalog'));
create policy "Permitted staff can change camp years"
on public.camp_seasons for update to authenticated
using (public.has_staff_permission('catalog'))
with check (public.has_staff_permission('catalog'));
create policy "Permitted staff can delete camp years"
on public.camp_seasons for delete to authenticated
using (public.has_staff_permission('catalog'));

create trigger audit_camp_seasons
after insert or update or delete on public.camp_seasons
for each row execute function public.write_audit_log();

alter table public.catalog_items
  add column camp_season_id uuid references public.camp_seasons(id) on delete set null;
create index catalog_items_camp_season_idx on public.catalog_items (camp_season_id)
  where camp_season_id is not null;

-- Summer 2027: take the year's details from the 2027 camp entry that has the
-- fullest description, and put every 2027 camp week under it.
insert into public.camp_seasons
  (year, title, status, short_description, description, image_path, location,
   camp_day_text, beforecare_text, aftercare_text)
select 2027, 'Summer Camp 2027', 'published', source.short_description, source.description,
  source.image_path, coalesce(source.location, 'Allens Lane Art Center'),
  '9:30 AM – 3:30 PM', '8:30 – 9:30 AM included', '3:30 – 5:30 PM · weekly option'
from (select 1) as one
left join lateral (
  select short_description, description, image_path, location
  from public.catalog_items
  where item_type = 'camp'
    and (extract(year from starts_on) = 2027 or slug like 'summer-camp-2027-week-%')
  order by char_length(coalesce(description, '')) desc, status = 'published' desc
  limit 1
) as source on true
on conflict (year) do nothing;

update public.catalog_items
set camp_season_id = (select id from public.camp_seasons where year = 2027)
where item_type = 'camp'
  and camp_season_id is null
  and (extract(year from starts_on) = 2027 or slug like 'summer-camp-2027-week-%');

-- Week 1 was renamed to the year's name while there was nowhere else to put it.
update public.catalog_items
set title = 'Summer Camp Week 1', updated_at = now()
where slug = 'summer-camp-2027-week-1' and title = 'Summer Camp 2027';

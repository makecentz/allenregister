-- Morning and afternoon locations for each camp age group.
--
-- A camp year has one summer chart (catalog_item_id is null) that fills in
-- every week. A week can also have its own full chart, used instead of the
-- summer chart for that week only.
--
-- assignments holds one entry per filled-in box, "age group|am or pm|weekday"
-- (Monday is 1) to location, e.g. {"5-6|am|1": "Theater"}.
create table public.camp_location_charts (
  id uuid primary key default gen_random_uuid(),
  camp_season_id uuid not null references public.camp_seasons(id) on delete cascade,
  catalog_item_id uuid references public.catalog_items(id) on delete cascade,
  assignments jsonb not null default '{}'::jsonb check (jsonb_typeof(assignments) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (camp_season_id, catalog_item_id)
);
create index camp_location_charts_week_idx on public.camp_location_charts (catalog_item_id);

-- Only real boxes and locations, and never two groups in one place at once.
-- Keep the location names the same as CAMP_LOCATIONS in src/lib/camp-locations.ts.
create or replace function public.check_camp_location_chart()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.catalog_item_id is not null and not exists (
    select 1 from public.catalog_items c
    where c.id = new.catalog_item_id and c.item_type = 'camp' and c.camp_season_id = new.camp_season_id
  ) then
    raise exception 'That week is not part of this camp year.';
  end if;
  if exists (
    select 1 from jsonb_each_text(new.assignments) as a(box, location)
    where a.box !~ '^(5-6|7-8|9-10|11-12)\|(am|pm)\|[1-5]$'
      or a.location is null
      or a.location not in ('Theater', 'Ceramics', 'Studio 1', 'Studio 2')
  ) then
    raise exception 'The location chart has an unknown age group, day or location.';
  end if;
  if exists (
    select 1 from jsonb_each_text(new.assignments) as a(box, location)
    group by split_part(a.box, '|', 2), split_part(a.box, '|', 3), a.location
    having count(*) > 1
  ) then
    raise exception 'Two age groups are in the same location at the same time.';
  end if;
  return new;
end;
$$;
revoke all on function public.check_camp_location_chart() from public, anon, authenticated;

create trigger check_camp_location_chart
before insert or update on public.camp_location_charts
for each row execute function public.check_camp_location_chart();

create trigger audit_camp_location_charts
after insert or update or delete on public.camp_location_charts
for each row execute function public.write_audit_log();

-- Staff only: families never see where a group is.
alter table public.camp_location_charts enable row level security;
revoke all on table public.camp_location_charts from anon, authenticated;
grant select, insert, update, delete on table public.camp_location_charts to authenticated;
create policy "Staff can view camp locations"
on public.camp_location_charts for select to authenticated
using (public.is_allens_lane_staff());
create policy "Permitted staff can add camp locations"
on public.camp_location_charts for insert to authenticated
with check (public.has_staff_permission('catalog'));
create policy "Permitted staff can change camp locations"
on public.camp_location_charts for update to authenticated
using (public.has_staff_permission('catalog'))
with check (public.has_staff_permission('catalog'));
create policy "Permitted staff can delete camp locations"
on public.camp_location_charts for delete to authenticated
using (public.has_staff_permission('catalog'));

-- One group's location on one weekday (Monday is 1) of a camp week, from the
-- week's own chart if it has one, or else the summer chart. Used by reports.
-- Runs as the caller, so only staff get an answer.
create or replace function public.camp_group_location(week_id uuid, age_group text, period text, weekday integer)
returns text
language sql
stable
set search_path = public
as $$
  select l.assignments ->> format('%s|%s|%s', $2, $3, $4)
  from public.catalog_items c
  join public.camp_location_charts l
    on l.camp_season_id = c.camp_season_id and (l.catalog_item_id = c.id or l.catalog_item_id is null)
  where c.id = $1
  order by l.catalog_item_id nulls last
  limit 1;
$$;
revoke all on function public.camp_group_location(uuid, text, text, integer) from public, anon;
grant execute on function public.camp_group_location(uuid, text, text, integer) to authenticated;

-- The hours shown next to AM and PM. Staff can change them per camp year.
alter table public.camp_seasons
  add column am_time_text text not null default '8:00 AM – 12:00 PM'
    check (char_length(am_time_text) between 1 and 100),
  add column pm_time_text text not null default '1:00 PM – 4:00 PM'
    check (char_length(pm_time_text) between 1 and 100);

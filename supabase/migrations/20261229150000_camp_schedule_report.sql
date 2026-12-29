-- Summer camp schedule in the report builder: one row per camp week and age
-- group, in date order, with the group's rooms and how many campers are paid.
-- Holds counts only, no names. Safe to run again.
-- Run 20261229130000_camp_group_locations.sql first.
drop view if exists public.report_camp_schedule;

create view public.report_camp_schedule as
with groups (age_group, sort_order) as (
  -- Keep the same as CAMP_AGE_GROUPS in src/lib/camp.ts. Campers with no age
  -- group yet get their own row, shown only when there are any.
  values ('5-6', 1), ('7-8', 2), ('9-10', 3), ('11-12', 4), (null, 5)
), paid as (
  select r.catalog_item_id, p.age_group, count(*)::integer as campers
  from public.registrations r left join public.camper_profiles p on p.participant_id = r.participant_id
  where r.status = 'confirmed'
  group by r.catalog_item_id, p.age_group
)
select
  coalesce(nullif(trim(regexp_replace(c.title, '^summer camp\s*', '', 'i')), ''), c.title) as week,
  c.starts_on as start_date,
  c.ends_on as end_date,
  coalesce('Ages ' || g.age_group, 'No age group yet') as camp_group,
  coalesce(n.campers, 0) as campers,
  nullif(c.metadata->>'theme', '') as weekly_theme,
  rooms.am as am_location,
  rooms.pm as pm_location,
  coalesce(nullif(c.description, ''), c.short_description) as description,
  (c.price_cents / 100.0)::numeric(10,2) as tuition,
  s.year as camp_year,
  c.status as week_status
from public.catalog_items c
cross join groups g
left join public.camp_seasons s on s.id = c.camp_season_id
left join paid n on n.catalog_item_id = c.id and n.age_group is not distinct from g.age_group
-- Rooms change by weekday: one name when all five days match, otherwise each
-- day that is set, like "Mon Theater, Tue Ceramics".
left join lateral (
  select
    case when count(am) = 5 and count(distinct am) = 1 then min(am) else string_agg(day || ' ' || am, ', ' order by n) end as am,
    case when count(pm) = 5 and count(distinct pm) = 1 then min(pm) else string_agg(day || ' ' || pm, ', ' order by n) end as pm
  from (
    select d.n, d.day, public.camp_group_location(c.id, g.age_group, 'am', d.n) as am,
      public.camp_group_location(c.id, g.age_group, 'pm', d.n) as pm
    from (values (1, 'Mon'), (2, 'Tue'), (3, 'Wed'), (4, 'Thu'), (5, 'Fri')) d (n, day)
  ) days
) rooms on g.age_group is not null
where c.item_type = 'camp' and (g.age_group is not null or n.campers > 0)
order by c.starts_on nulls last, c.title, g.sort_order;

revoke all on public.report_camp_schedule from public, anon, authenticated, service_role;

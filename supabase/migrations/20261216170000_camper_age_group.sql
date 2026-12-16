-- Camp age group chosen on the registration form (5-6, 7-8, 9-10, 11-12),
-- kept with the camper's form so staff can build rosters by group.
alter table public.camper_profiles
  add column age_group text check (age_group is null or age_group in ('5-6', '7-8', '9-10', '11-12'));

create index camper_profiles_age_group_idx on public.camper_profiles (age_group);

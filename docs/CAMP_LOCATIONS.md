# Camp AM / PM locations

Staff with the Catalog permission set where each age group is, morning and
afternoon, on **Summer camp > (camp year) > AM / PM locations**.

- **Whole summer** is one Monday to Friday chart that fills in every week.
- Pick a week to change that week only. It then keeps its own full chart, so
  later changes to the summer chart don't reach it. **Go back to the summer
  chart** removes the week's own chart.
- Two age groups can't be saved in the same location at the same time. Empty
  spots can be saved and are counted.
- The AM and PM hours are labels, saved per camp year on the summer chart.

Locations show on the camp year's roster table, printed rosters, the CSV
export, roster emails, class charts and camp attendance. Families don't see
them.

## Setup

Run `supabase/migrations/20261229130000_camp_group_locations.sql` in Supabase.
Until then the pages work, but every location shows as not set and saving fails.

## Changing the list of locations

The names are in `CAMP_LOCATIONS` (`src/lib/camp-locations.ts`) and in the
`check_camp_location_chart()` database function. Change both.

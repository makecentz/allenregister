# Custom report builder

`/admin/reports/builder` lets admins build their own reports from the database:

1. Pick a table.
2. Pick columns, including columns from linked tables (for example a registration's participant name or class title, or the account email). Date columns can be grouped by day, week, month, quarter or year. Choosing a total (count, sum, average, lowest, highest) groups the report by the other columns.
3. Add filters (is, contains, is one of, before/after, in the last N days, empty / not empty, ...).
4. Sort and choose how many rows to show (up to 5,000).
5. Run it to see the results on the page, download a CSV, or print / save as PDF. Save it by name to run again later; opening a saved report runs it straight away.

## Customer reports

The table menu starts with three ready-made tables (`20261227250000_customer_report_views.sql`). They join data from the old system with current data and need the **Customers** permission.

- **Customers:** one row per customer, with every contact detail, membership, classes and camp weeks taken, tuition, donations, balance, credit hold and flag. Staff accounts are left out, so the count matches the dashboard.
- **Campers and children:** one row per person on an account, with every camp form answer, which documents are uploaded, and their parent's contact details (`20261227270000_camper_report_fields.sql`). Photo waiver is yes only when the answer was yes. Unanswered counts as no.
- **Classes and camp weeks taken:** one row per enrollment from either system. Old rows have no price, because only each account's tuition total was imported.

A detail added to `customer_details` later must also be added to `report_customers`; a database test checks this. The same goes for a new camp form question and `report_children`.

## Summer camp report

**Reports > Summer camp** opens the builder on the Summer camp schedule table with its columns filled in, ready to run: Week, Start Date, End Date, Group, Number of Campers, Weekly Theme, AM, PM, Description and Tuition. There is one row per camp week and age group (`20261229150000_camp_schedule_report.sql`).

- **Number of Campers** counts paid campers. Campers with no age group get their own row.
- **AM and PM** are the group's rooms from the location chart: one name if it is the same all week, otherwise a list by day.
- **Weekly Theme, Description and Tuition** come from the camp week's own page in Admin > Summer camp.
- Archived weeks are filtered out until you remove that filter. Camp year can be added as a column or filter.

The age groups in this view must match `CAMP_AGE_GROUPS` in `src/lib/camp.ts`.

## Setup

Run `supabase/migrations/20261217090000_custom_report_builder.sql` in Supabase. It adds the **Custom report builder** permission and gives it to every admin who already has **Reports**. The super user always has it and can grant or remove it on the Staff page.

## Safety

- The page never sends SQL. It sends a JSON description, and `run_custom_report()` checks every table and column against the database catalog before building a read-only `SELECT`. Values are always quoted, and each report stops after 20 seconds.
- Scholarships need the Scholarships permission, the audit log needs Audit log, mailer settings need Mailer settings, account flags and notes need Customers, and staff access tables are super user only.
- Columns that look like secrets (`token`, `hash`, `password`, `secret`, `api_key`) are hidden.
- Account emails come from the `report_accounts` view, which cannot be read through the API.

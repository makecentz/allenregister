-- Ready-made report builder tables that join old-system and current data, so a
-- report can use any customer field without knowing which table holds it:
--   report_customers      one row per customer (staff accounts left out)
--   report_children       one row per person on a customer's account
--   report_class_history  one row per class or camp week, old and new
-- They need the Customers permission and cannot be read through the API.
-- Safe to run again.
drop view if exists public.report_children, public.report_class_history, public.report_customers;

create view public.report_customers as
with today as (select (now() at time zone 'America/New_York')::date as d),
standing as (
  -- The current membership if there is one, otherwise the latest to end. A
  -- membership here wins over the same one from the old system.
  select distinct on (account_id) account_id, plan, ends_on, active
  from (
    select m.account_id, c.title as plan, (m.expires_at at time zone 'UTC')::date as ends_on,
      m.status = 'active' and m.expires_at > now() as active, 0 as source
    from public.memberships m join public.catalog_items c on c.id = m.catalog_item_id
    union all
    select i.account_id, i.membership_level, i.membership_expires_on, i.membership_expires_on >= today.d, 1
    from public.imported_accounts i, today where i.membership_expires_on is not null
  ) terms
  order by account_id, active desc, ends_on desc, source
), people as (
  select account_id, count(*) as children,
    count(*) filter (where extract(year from age(today.d, birth_date)) between 5 and 12) as camp_age_children
  from public.participants, today where not is_account_holder group by account_id
), enrolled as (
  select account_id, count(*) filter (where kind = 'class') as classes, count(*) filter (where kind = 'camp') as camps,
    min(starts_on) as first_on, max(starts_on) as last_on, sum(price_cents) as paid_cents
  from (
    select r.account_id, c.item_type as kind, c.starts_on, r.price_cents
    from public.registrations r join public.catalog_items c on c.id = r.catalog_item_id where r.status = 'confirmed'
    union all
    select account_id, kind, starts_on, 0 from public.imported_program_history
  ) entries group by account_id
), given as (
  select account_id, count(*) as gifts, sum(amount_cents) as cents, max(created_at) as last_at,
    (array_agg(amount_cents order by created_at desc))[1] as last_cents
  from public.donations where status = 'paid' group by account_id
)
select
  coalesce(nullif(p.full_name, ''), nullif(u.raw_user_meta_data->>'full_name', '')) as name,
  u.email::text as email,
  d.phone, d.other_phone, d.other_email, d.street, d.city, d.state, d.zip,
  coalesce(s.active, false) as member,
  s.plan as membership_level,
  s.ends_on as membership_ends_on,
  coalesce(k.children, 0) as children,
  coalesce(k.camp_age_children, 0) as camp_age_children,
  coalesce(e.classes, 0) as classes_taken,
  coalesce(e.camps, 0) as camp_weeks_taken,
  least(e.first_on, i.first_enrolled_on) as first_enrolled_on,
  greatest(e.last_on, i.last_enrolled_on) as last_enrolled_on,
  (coalesce(i.tuition_cents, 0) + coalesce(e.paid_cents, 0))::bigint as tuition_paid_cents,
  (coalesce(i.donation_count, 0) + coalesce(g.gifts, 0))::bigint as donation_count,
  (coalesce(i.donation_cents, 0) + coalesce(g.cents, 0))::bigint as total_donated_cents,
  coalesce((g.last_at at time zone 'America/New_York')::date, i.last_donation_on) as last_donation_on,
  coalesce(g.last_cents::bigint, i.last_donation_cents) as last_donation_cents,
  d.balance_cents as account_balance_cents,
  coalesce(d.credit_hold, false) as credit_hold,
  coalesce(d.do_not_contact, false) as do_not_contact,
  exists (select 1 from public.account_flags f where f.account_id = u.id and f.cleared_at is null) as flagged_to_call_office,
  d.salutation, d.gender, d.birth_date,
  extract(year from age(today.d, d.birth_date))::integer as age,
  d.company, d.job_title, d.emergency_contact, d.other_adults,
  d.customer_since,
  i.account_id is not null as from_old_system,
  u.created_at as account_created_at,
  u.id as account_id
from auth.users u
cross join today
left join public.profiles p on p.id = u.id
left join public.customer_details d on d.id = u.id
left join public.imported_accounts i on i.account_id = u.id
left join standing s on s.account_id = u.id
left join people k on k.account_id = u.id
left join enrolled e on e.account_id = u.id
left join given g on g.account_id = u.id
where not exists (select 1 from public.staff_roles r where r.user_id = u.id);

create view public.report_class_history as
with today as (select (now() at time zone 'America/New_York')::date as d)
select h.person, h.kind, h.title, h.session, h.starts_on, h.ends_on, h.status, h.price_cents, h.member_price,
  h.from_old_system, h.registered_at,
  c.birth_date as person_birth_date, c.gender as person_gender,
  coalesce(nullif(p.full_name, ''), nullif(u.raw_user_meta_data->>'full_name', '')) as customer_name,
  u.email::text as customer_email, d.phone as customer_phone, d.city as customer_city, d.zip as customer_zip,
  h.participant_id, h.account_id
from (
  select r.account_id, r.participant_id, trim(k.first_name || ' ' || k.last_name) as person, i.item_type as kind, i.title,
    null::text as session, i.starts_on, i.ends_on,
    case when r.status <> 'confirmed' then replace(r.status, '_', ' ')
      when i.ends_on < today.d then 'completed' else 'enrolled' end as status,
    r.price_cents, r.member_price, false as from_old_system, r.created_at as registered_at
  from public.registrations r
  join public.catalog_items i on i.id = r.catalog_item_id
  join public.participants k on k.id = r.participant_id
  cross join today
  union all
  select o.account_id, o.participant_id, o.person_name, o.kind, o.title, o.session_name, o.starts_on, o.ends_on,
    case when coalesce(o.ends_on, o.starts_on) >= today.d then 'enrolled' else 'completed' end,
    null, false, true, null
  from public.imported_program_history o cross join today
) h
join auth.users u on u.id = h.account_id
left join public.profiles p on p.id = h.account_id
left join public.customer_details d on d.id = h.account_id
left join public.participants c on c.id = h.participant_id;

create view public.report_children as
select k.first_name, k.last_name, k.birth_date,
  extract(year from age((now() at time zone 'America/New_York')::date, k.birth_date))::integer as age,
  k.gender, a.age_group as camp_age_group, a.grade_completed,
  coalesce(h.classes, 0) as classes_taken, coalesce(h.camps, 0) as camp_weeks_taken, h.last_on as last_enrolled_on,
  c.name as parent_name, c.email as parent_email, c.phone as parent_phone,
  c.street, c.city, c.state, c.zip, c.emergency_contact, c.member, c.do_not_contact,
  exists (select 1 from public.imported_participants i where i.participant_id = k.id) as from_old_system,
  k.id as participant_id, k.account_id
from public.participants k
join public.report_customers c on c.account_id = k.account_id
left join public.camper_profiles a on a.participant_id = k.id
left join (
  select participant_id, count(*) filter (where kind = 'class') as classes, count(*) filter (where kind = 'camp') as camps,
    max(starts_on) as last_on
  from public.report_class_history where status in ('completed', 'enrolled') group by participant_id
) h on h.participant_id = k.id
where not k.is_account_holder;

revoke all on public.report_customers, public.report_children, public.report_class_history
  from public, anon, authenticated, service_role;

create or replace function public.report_table_permission(p_table text)
returns text
language sql
immutable
as $$
  select case
    when p_table in ('scholarships') then 'scholarships'
    when p_table in ('audit_log') then 'audit_log'
    when p_table in ('mailer_settings') then 'mailer_settings'
    when p_table in ('account_flags', 'account_notes', 'customer_details') then 'customers'
    when p_table in ('report_customers', 'report_children', 'report_class_history') then 'customers'
    when p_table like 'imported\_%' then 'customers'
    when p_table like 'staff\_roles' or p_table like 'staff\_permission%' then 'super_admin'
    else null
  end;
$$;

-- Admin roles and permissions.
--
-- Two kinds of staff account:
--   * super_admin: the super user. Can do everything, and is the only one who
--     can make people admins or change what they can do.
--   * admin: can use only the parts of the staff portal they are granted in
--     staff_permissions (for example, receiving shipments but not adjusting
--     stock, or the box office but not refunds).
--
-- Existing accounts keep the access they had: old 'admin' rows become super
-- users, and old 'staff' rows become admins with every permission staff had
-- before (everything except scholarships and the audit log). The super user
-- can then trim each admin's permissions in Admin → Admins & permissions.
--
-- Every role and permission change is written to the audit log.

-- ---------------------------------------------------------------------------
-- 1. Roles
-- ---------------------------------------------------------------------------
alter table public.staff_roles drop constraint if exists staff_roles_role_check;
update public.staff_roles set role = case role when 'admin' then 'super_admin' else 'admin' end
where role in ('admin', 'staff');
alter table public.staff_roles
  add constraint staff_roles_role_check check (role in ('super_admin', 'admin'));

-- ---------------------------------------------------------------------------
-- 2. The list of permissions (the app shows the same list; keep in step with
--    src/lib/permissions.ts, which a unit test checks).
-- ---------------------------------------------------------------------------
create table public.staff_permission_types (
  key text primary key check (key ~ '^[a-z_]+$'),
  label text not null,
  sort_order integer not null default 0
);

insert into public.staff_permission_types (key, label, sort_order) values
  ('catalog', 'Classes, camp, events and instructors', 10),
  ('products', 'Shop products', 20),
  ('inventory_receive', 'Receive shipments', 30),
  ('inventory_adjust', 'Adjust stock', 40),
  ('orders', 'Orders', 50),
  ('refunds', 'Refunds', 60),
  ('box_office', 'Box office', 70),
  ('ticket_exchanges', 'Ticket exchanges', 80),
  ('check_in', 'Ticket check-in', 90),
  ('attendance', 'Class attendance', 100),
  ('waitlist', 'Waitlists', 110),
  ('customers', 'Customers', 120),
  ('memberships', 'Memberships', 130),
  ('account_credit', 'Account credit', 140),
  ('discounts', 'Promo codes', 150),
  ('scholarships', 'Scholarships', 160),
  ('payment_plans', 'Payment plans', 170),
  ('donations', 'Donation funds', 180),
  ('communications', 'Program emails', 190),
  ('mailer', 'Allens Lane Mailer', 200),
  ('mailer_settings', 'Mailer settings', 210),
  ('reports', 'Reports', 220),
  ('audit_log', 'Audit log', 230);

alter table public.staff_permission_types enable row level security;
revoke all on public.staff_permission_types from anon, authenticated;
grant select on public.staff_permission_types to authenticated;
create policy "Signed-in people can read the permission list"
on public.staff_permission_types for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- 3. Permissions granted to each admin
-- ---------------------------------------------------------------------------
create table public.staff_permissions (
  user_id uuid not null references public.staff_roles(user_id) on delete cascade,
  permission text not null references public.staff_permission_types(key) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, permission)
);

-- Old staff accounts keep everything they could do before.
insert into public.staff_permissions (user_id, permission)
select staff_roles.user_id, types.key
from public.staff_roles
cross join public.staff_permission_types types
where staff_roles.role = 'admin'
  and types.key not in ('scholarships', 'audit_log', 'mailer_settings');

-- ---------------------------------------------------------------------------
-- 4. Permission checks
-- ---------------------------------------------------------------------------
create or replace function public.staff_has_permission(p_user_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user_id is not null and (
    exists (select 1 from public.staff_roles where user_id = p_user_id and role = 'super_admin')
    or exists (
      select 1 from public.staff_permissions
      join public.staff_roles using (user_id)
      where staff_permissions.user_id = p_user_id
        and staff_permissions.permission = p_permission
    )
  );
$$;
revoke all on function public.staff_has_permission(uuid, text) from public, anon, authenticated;

-- For the current request: the signed-in staff member, or the staff member
-- server code is acting for (the x-audit-actor header on the service role).
create or replace function public.has_staff_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select public.staff_has_permission(actor.actor_id, p_permission)
     from public.audit_actor() actor
     where actor.actor_kind = 'staff'),
    false
  );
$$;
revoke all on function public.has_staff_permission(text) from public;
grant execute on function public.has_staff_permission(text) to anon, authenticated, service_role;

create or replace function public.is_allens_lane_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.staff_roles where user_id = auth.uid() and role = 'super_admin');
$$;
revoke all on function public.is_allens_lane_super_admin() from public;
grant execute on function public.is_allens_lane_super_admin() to anon, authenticated;

-- "Administrator only" now means the super user. Anything that used it and
-- should be grantable is switched to a permission below.
create or replace function public.is_allens_lane_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_allens_lane_super_admin();
$$;

-- ---------------------------------------------------------------------------
-- 5. Who can see roles and permissions
-- ---------------------------------------------------------------------------
alter table public.staff_permissions enable row level security;
revoke all on public.staff_permissions from anon, authenticated;
grant select on public.staff_permissions to authenticated;

create policy "Staff see their own permissions; the super user sees all"
on public.staff_permissions for select to authenticated
using ((select auth.uid()) = user_id or public.is_allens_lane_super_admin());

create policy "The super user can see every staff role"
on public.staff_roles for select to authenticated
using (public.is_allens_lane_super_admin());

-- Roles and permissions change only through the functions below.
revoke insert, update, delete on public.staff_roles from anon, authenticated;

create trigger audit_staff_permissions after insert or update or delete on public.staff_permissions
  for each row execute function public.write_audit_log();

-- ---------------------------------------------------------------------------
-- 6. Super user tools: make someone an admin, change their permissions, or
--    take their access away.
-- ---------------------------------------------------------------------------
create or replace function public.set_staff_access(
  p_user_id uuid,
  p_role text,
  p_permissions text[]
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  wanted text[] := array(select distinct unnest(coalesce(p_permissions, '{}'::text[])));
  unknown text;
begin
  if auth.uid() is null or not public.is_allens_lane_super_admin() then
    raise exception 'Only the super user can change admin access.';
  end if;
  if p_role is null or p_role not in ('super_admin', 'admin') then
    raise exception 'Choose super user or admin.';
  end if;
  if p_user_id = auth.uid() and p_role <> 'super_admin' then
    raise exception 'You cannot remove your own super user access.';
  end if;
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'That account was not found.';
  end if;
  select permission into unknown
  from unnest(wanted) permission
  where permission not in (select key from public.staff_permission_types)
  limit 1;
  if unknown is not null then
    raise exception 'Unknown permission: %', unknown;
  end if;

  insert into public.staff_roles (user_id, role) values (p_user_id, p_role)
  on conflict (user_id) do update set role = excluded.role
  where public.staff_roles.role is distinct from excluded.role;

  if p_role = 'super_admin' then
    -- A super user can do everything, so separate grants are not kept.
    delete from public.staff_permissions where user_id = p_user_id;
  else
    delete from public.staff_permissions
    where user_id = p_user_id and permission <> all (wanted);
    insert into public.staff_permissions (user_id, permission, granted_by)
    select p_user_id, permission, auth.uid() from unnest(wanted) permission
    on conflict (user_id, permission) do nothing;
  end if;
end;
$$;
revoke all on function public.set_staff_access(uuid, text, text[]) from public, anon;
grant execute on function public.set_staff_access(uuid, text, text[]) to authenticated;

create or replace function public.remove_staff_access(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_allens_lane_super_admin() then
    raise exception 'Only the super user can change admin access.';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot remove your own super user access.';
  end if;
  -- Permissions go with the role (on delete cascade), each one logged.
  delete from public.staff_roles where user_id = p_user_id;
end;
$$;
revoke all on function public.remove_staff_access(uuid) from public, anon;
grant execute on function public.remove_staff_access(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Table access by permission. Any staff account can still read the
--    operational tables it could read before (they feed the dashboard); every
--    change now needs the matching permission.
-- ---------------------------------------------------------------------------
do $$
declare
  -- table, policy to replace, check for changes
  rules text[][] := array[
    ['catalog_items', 'Staff can manage catalog items',
      $c$public.has_staff_permission('catalog') or (item_type = 'product' and public.has_staff_permission('products'))$c$],
    ['catalog_sessions', 'Staff can manage catalog sessions', $c$public.has_staff_permission('catalog')$c$],
    ['catalog_categories', 'Staff can manage catalog categories', $c$public.has_staff_permission('catalog')$c$],
    ['catalog_item_categories', 'Staff can manage catalog item categories', $c$public.has_staff_permission('catalog')$c$],
    ['instructors', 'Staff manage instructors', $c$public.has_staff_permission('catalog')$c$],
    ['ticket_types', 'Staff can manage ticket types', $c$public.has_staff_permission('catalog')$c$],
    ['donation_funds', 'Staff can manage donation funds', $c$public.has_staff_permission('donations')$c$],
    ['registration_attendance', 'Staff can manage registration attendance', $c$public.has_staff_permission('attendance')$c$],
    ['waitlist_entries', 'Staff can manage waitlists', $c$public.has_staff_permission('waitlist')$c$],
    ['promo_codes', 'Staff can manage promo codes', $c$public.has_staff_permission('discounts')$c$],
    ['mailer_contacts', 'Staff manage Mailer contacts', $c$public.has_staff_permission('mailer')$c$],
    ['mailer_segments', 'Staff manage Mailer segments', $c$public.has_staff_permission('mailer')$c$],
    ['mailer_templates', 'Staff manage Mailer templates', $c$public.has_staff_permission('mailer')$c$],
    ['mailer_campaigns', 'Staff manage Mailer campaigns', $c$public.has_staff_permission('mailer')$c$],
    ['mailer_automations', 'Staff manage Mailer automations', $c$public.has_staff_permission('mailer')$c$]
  ];
  rule text[];
  read_check text;
begin
  foreach rule slice 1 in array rules loop
    execute format('drop policy if exists %I on public.%I', rule[2], rule[1]);
    -- Mailer contacts are personal data: only people with the Mailer can read them.
    read_check := case when rule[1] like 'mailer_%' then $c$public.has_staff_permission('mailer')$c$
                       else 'public.is_allens_lane_staff()' end;
    execute format('create policy %I on public.%I for select to authenticated using (%s)',
      'Staff can view ' || rule[1], rule[1], read_check);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)',
      'Permitted staff can add ' || rule[1], rule[1], rule[3]);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
      'Permitted staff can change ' || rule[1], rule[1], rule[3], rule[3]);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)',
      'Permitted staff can delete ' || rule[1], rule[1], rule[3]);
  end loop;
end;
$$;

-- Ticket check-in
drop policy if exists "Staff can check in issued tickets" on public.tickets;
create policy "Staff with check-in can check in issued tickets"
on public.tickets for update to authenticated
using (public.has_staff_permission('check_in') and status in ('issued', 'checked_in'))
with check (public.has_staff_permission('check_in') and status in ('issued', 'checked_in'));

-- Program emails
drop policy if exists "Staff can log program emails they send" on public.program_email_log;
create policy "Staff with program emails can log emails they send"
on public.program_email_log for insert to authenticated
with check (public.has_staff_permission('communications') and sent_by = (select auth.uid()));

-- Scholarships (household income) by permission, not just the super user
drop policy if exists "Customers can view their own scholarships" on public.scholarships;
create policy "Customers can view their own scholarships"
on public.scholarships for select to authenticated
using ((select auth.uid()) = account_id or public.has_staff_permission('scholarships'));
drop policy if exists "Administrators can review scholarships" on public.scholarships;
create policy "Staff with scholarships can review scholarships"
on public.scholarships for update to authenticated
using (public.has_staff_permission('scholarships'))
with check (public.has_staff_permission('scholarships'));

-- Audit log
drop policy if exists "Administrators can read the audit log" on public.audit_log;
create policy "Staff with the audit log permission can read it"
on public.audit_log for select to authenticated
using (public.has_staff_permission('audit_log'));

-- Mailer settings and messages
drop policy if exists "Staff can read Mailer settings" on public.mailer_settings;
create policy "Staff with the Mailer can read Mailer settings"
on public.mailer_settings for select to authenticated
using (public.has_staff_permission('mailer') or public.has_staff_permission('mailer_settings'));
drop policy if exists "Administrators can change Mailer settings" on public.mailer_settings;
create policy "Staff with Mailer settings can change them"
on public.mailer_settings for update to authenticated
using (public.has_staff_permission('mailer_settings'))
with check (public.has_staff_permission('mailer_settings'));
drop policy if exists "Staff can read Mailer messages" on public.mailer_messages;
create policy "Staff with the Mailer can read Mailer messages"
on public.mailer_messages for select to authenticated
using (public.has_staff_permission('mailer'));
drop policy if exists "Staff can read Mailer events" on public.mailer_events;
create policy "Staff with the Mailer can read Mailer events"
on public.mailer_events for select to authenticated
using (public.has_staff_permission('mailer'));

-- ---------------------------------------------------------------------------
-- 8. Shop stock: a product editor cannot change the count directly. Stock
--    moves only through receiving, adjustments, sales and refunds.
-- ---------------------------------------------------------------------------
create or replace function public.guard_direct_inventory_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
    and old.inventory_quantity is distinct from new.inventory_quantity
    and coalesce(current_setting('allens_lane.inventory_reason', true), '') = ''
    and not public.staff_has_permission(auth.uid(), 'inventory_adjust') then
    raise exception 'Only staff with the Adjust stock permission can change stock counts.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_direct_inventory_change() from public, anon, authenticated;

create trigger catalog_items_guard_inventory
before update of inventory_quantity on public.catalog_items
for each row execute function public.guard_direct_inventory_change();

-- ---------------------------------------------------------------------------
-- 9. Staff functions check the specific permission. Each function's current
--    definition is patched in place so nothing else in it changes; the
--    migration stops if a function no longer looks as expected.
-- ---------------------------------------------------------------------------
do $$
declare
  patches text[][] := array[
    ['receive_inventory_shipment',
     $o$if who.actor_kind is distinct from 'staff' then
    raise exception 'Only staff can receive shipments.';$o$,
     $n$if who.actor_kind is distinct from 'staff' or not public.staff_has_permission(who.actor_id, 'inventory_receive') then
    raise exception 'Only staff with the Receive shipments permission can receive shipments.';$n$],
    ['adjust_inventory',
     $o$if who.actor_kind is distinct from 'staff' then
    raise exception 'Only staff can adjust stock.';$o$,
     $n$if who.actor_kind is distinct from 'staff' or not public.staff_has_permission(who.actor_id, 'inventory_adjust') then
    raise exception 'Only staff with the Adjust stock permission can adjust stock.';$n$],
    ['restock_refunded_order',
     $o$if who.actor_kind is distinct from 'staff' then
    raise exception 'Only staff can return items to stock.';$o$,
     $n$if who.actor_kind is distinct from 'staff' or not (public.staff_has_permission(who.actor_id, 'refunds') or public.staff_has_permission(who.actor_id, 'inventory_adjust')) then
    raise exception 'Only staff with the Refunds or Adjust stock permission can return items to stock.';$n$],
    ['create_box_office_order',
     $o$if staff_id is null or not public.is_allens_lane_staff() then$o$,
     $n$if staff_id is null or not public.staff_has_permission(staff_id, 'box_office') then$n$],
    ['void_box_office_order',
     $o$if auth.uid() is null or not public.is_allens_lane_staff() then$o$,
     $n$if auth.uid() is null or not public.staff_has_permission(auth.uid(), 'box_office') then$n$],
    ['exchange_tickets',
     $o$if staff_id is null or not public.is_allens_lane_staff() then$o$,
     $n$if staff_id is null or not public.staff_has_permission(staff_id, 'ticket_exchanges') then$n$],
    ['convert_registration_to_credit',
     $o$if auth.uid() is null or not public.is_allens_lane_staff() then$o$,
     $n$if auth.uid() is null or not public.staff_has_permission(auth.uid(), 'account_credit') then$n$],
    ['adjust_account_credit',
     $o$if auth.uid() is null or not public.is_allens_lane_staff() then$o$,
     $n$if auth.uid() is null or not public.staff_has_permission(auth.uid(), 'account_credit') then$n$],
    ['mailer_require_staff',
     $o$if auth.uid() is null or not public.is_allens_lane_staff() then$o$,
     $n$if auth.uid() is null or not public.staff_has_permission(auth.uid(), 'mailer') then$n$]
  ];
  patch text[];
  fn oid;
  fn_count integer;
  definition text;
  patched text;
begin
  foreach patch slice 1 in array patches loop
    select count(*), min(p.oid) into fn_count, fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = patch[1];
    if fn_count <> 1 then
      raise exception 'Expected one function named %, found %', patch[1], fn_count;
    end if;
    definition := pg_get_functiondef(fn);
    if position(patch[2] in definition) = 0 then
      raise exception 'Function % has changed; update this migration', patch[1];
    end if;
    patched := replace(definition, patch[2], patch[3]);
    execute patched;
  end loop;
end;
$$;

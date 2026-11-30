-- Audit log: an append-only record of staff edits, refunds, discounts and
-- automatic payment updates. Rows are written only by triggers, can never be
-- edited or deleted through the API, and are readable by administrators only.

create table public.audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_kind text not null check (actor_kind in ('staff', 'system')),
  action text not null check (action in ('insert', 'update', 'delete')),
  table_name text not null,
  record_id text,
  changes jsonb not null default '{}'::jsonb
);

create index audit_log_occurred_idx on public.audit_log (occurred_at desc);
create index audit_log_table_idx on public.audit_log (table_name, occurred_at desc);
create index audit_log_actor_idx on public.audit_log (actor_id, occurred_at desc);
create index audit_log_record_idx on public.audit_log (record_id);

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

create policy "Administrators can read the audit log"
on public.audit_log for select to authenticated
using (public.is_allens_lane_admin());

-- Works out who made a change.
--  * A signed-in staff member: their own user id.
--  * Server code using the service role on a staff member's behalf: the
--    x-audit-actor request header. Only the service role can set it, so a
--    customer cannot impersonate staff.
--  * Anything else with no user (Stripe webhooks, scheduled jobs): system.
-- Changes made by customers to their own records are not audited here.
create or replace function public.audit_actor()
returns table (actor_id uuid, actor_kind text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  claims jsonb := coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
  headers jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  header_actor text;
begin
  if uid is not null then
    if exists (select 1 from public.staff_roles where user_id = uid) then
      return query select uid, 'staff'::text;
    end if;
    return;
  end if;
  header_actor := headers->>'x-audit-actor';
  if coalesce(claims->>'role', '') = 'service_role'
    and header_actor ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return query select header_actor::uuid, 'staff'::text;
    return;
  end if;
  return query select null::uuid, 'system'::text;
end;
$$;

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  who record;
  old_row jsonb;
  new_row jsonb;
  diff jsonb := '{}'::jsonb;
  key text;
  -- Never copy these into the log: noisy timestamps and private scholarship
  -- answers (household income, size and personal reasons).
  skipped text[] := array['updated_at', 'created_at', 'reason', 'income_range', 'household_size'];
begin
  select * into who from public.audit_actor();
  if who.actor_kind is null then
    return coalesce(new, old);
  end if;

  if tg_op in ('UPDATE', 'DELETE') then
    old_row := to_jsonb(old) - skipped;
  end if;
  if tg_op in ('UPDATE', 'INSERT') then
    new_row := to_jsonb(new) - skipped;
  end if;

  if tg_op = 'UPDATE' then
    for key in select jsonb_object_keys(new_row) loop
      if (old_row->key) is distinct from (new_row->key) then
        diff := diff || jsonb_build_object(key, jsonb_build_array(old_row->key, new_row->key));
      end if;
    end loop;
    if diff = '{}'::jsonb then
      return new;
    end if;
  elsif tg_op = 'INSERT' then
    diff := new_row;
  else
    diff := old_row;
  end if;

  insert into public.audit_log (actor_id, actor_kind, action, table_name, record_id, changes)
  values (
    who.actor_id,
    who.actor_kind,
    lower(tg_op),
    tg_table_name,
    coalesce(new_row->>'id', old_row->>'id', new_row->>'user_id', old_row->>'user_id'),
    diff
  );
  return coalesce(new, old);
end;
$$;

revoke all on function public.audit_actor() from public, anon, authenticated;
revoke all on function public.write_audit_log() from public, anon, authenticated;

do $$
declare
  audited text[] := array[
    'catalog_items', 'catalog_sessions', 'ticket_types', 'donation_funds',
    'instructors', 'staff_roles', 'orders', 'ticket_orders', 'tickets',
    'registrations', 'registration_attendance', 'waitlist_entries',
    'gift_certificates', 'memberships', 'donations', 'promo_codes',
    'scholarships', 'payment_plans'
  ];
  table_name text;
begin
  foreach table_name in array audited loop
    execute format(
      'create trigger audit_%1$s after insert or update or delete on public.%1$I for each row execute function public.write_audit_log()',
      table_name
    );
  end loop;
end;
$$;

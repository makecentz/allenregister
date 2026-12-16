-- Custom report builder (/admin/reports/builder).
--
-- Admins with the new "report_builder" permission pick a table, the columns
-- they want (including columns from linked tables), filters, grouping and
-- totals, and sort order. The page sends that choice as JSON to
-- run_custom_report(), which checks every table and column name against the
-- real database catalog and builds a read-only SELECT from it. No SQL typed by
-- a person is ever run, and values are always quoted as literals.
--
-- Some tables need the permission that already guards them elsewhere
-- (scholarships hold household income, the audit log, mailer settings, staff
-- access). Columns that hold secrets (tokens, hashes, passwords) are hidden.
--
-- Reports can be saved by name in saved_reports and run again later.

insert into public.staff_permission_types (key, label, sort_order) values
  ('report_builder', 'Custom report builder', 235)
on conflict (key) do nothing;

-- Everyone who can already see reports can build them too; the super user can
-- take it away on the Staff page.
insert into public.staff_permissions (user_id, permission)
select user_id, 'report_builder' from public.staff_permissions where permission = 'reports'
on conflict do nothing;

-- Which permission a table needs on top of report_builder. null = none extra;
-- 'super_admin' = only the super user.
create or replace function public.report_table_permission(p_table text)
returns text
language sql
immutable
as $$
  select case
    when p_table in ('scholarships') then 'scholarships'
    when p_table in ('audit_log') then 'audit_log'
    when p_table in ('mailer_settings') then 'mailer_settings'
    when p_table like 'staff\_roles' or p_table like 'staff\_permission%' then 'super_admin'
    else null
  end;
$$;

create or replace function public.report_table_allowed(p_table text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  needed text := public.report_table_permission(p_table);
begin
  if needed is null then
    return true;
  elsif needed = 'super_admin' then
    return exists (
      select 1 from public.staff_roles r, public.audit_actor() a
      where r.user_id = a.actor_id and a.actor_kind = 'staff' and r.role = 'super_admin');
  end if;
  return public.has_staff_permission(needed);
end;
$$;
revoke all on function public.report_table_allowed(text) from public, anon, authenticated;

create or replace function public.report_column_hidden(p_column text)
returns boolean
language sql
immutable
as $$
  select p_column ~* '(^|_)(token|secret|password|hash)(_|$)' or p_column ~* 'api_key';
$$;

-- Sign-in accounts live outside the app's tables. This view gives reports the
-- account email and name; it is not readable through the API.
create or replace view public.report_accounts as
select u.id, u.email::text as email, p.full_name, u.created_at
from auth.users u
left join public.profiles p on p.id = u.id;
revoke all on public.report_accounts from public, anon, authenticated;

-- Where a single-column link (foreign key) points. Links to auth.users point
-- to report_accounts instead.
create or replace function public.report_link(p_rel oid, p_column text)
returns table (ref_table text, ref_column text, ref_oid oid)
language sql
stable
security definer
set search_path = public
as $$
  select
    case when fk.confrelid = 'auth.users'::regclass then 'report_accounts' else rc.relname::text end,
    case when fk.confrelid = 'auth.users'::regclass then 'id' else ra.attname::text end,
    case when fk.confrelid = 'auth.users'::regclass then 'public.report_accounts'::regclass::oid else rc.oid end
  from pg_constraint fk
  join pg_attribute la on la.attrelid = fk.conrelid and la.attnum = fk.conkey[1]
  join pg_class rc on rc.oid = fk.confrelid
  join pg_namespace rn on rn.oid = rc.relnamespace
  join pg_attribute ra on ra.attrelid = fk.confrelid and ra.attnum = fk.confkey[1]
  where fk.contype = 'f' and fk.conrelid = p_rel and array_length(fk.conkey, 1) = 1
    and la.attname = p_column
    and (rn.nspname = 'public' or fk.confrelid = 'auth.users'::regclass)
    and public.report_table_allowed(
      case when fk.confrelid = 'auth.users'::regclass then 'report_accounts' else rc.relname::text end)
  limit 1;
$$;
revoke all on function public.report_link(oid, text) from public, anon, authenticated;

-- Tables, columns and many-to-one links the current admin may report on.
create or replace function public.report_builder_schema()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not public.has_staff_permission('report_builder') then
    raise exception 'You do not have permission to use the custom report builder.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(t order by t->>'name'), '[]'::jsonb) into result
  from (
    select jsonb_build_object(
      'name', c.relname::text,
      'columns', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'name', a.attname::text,
          'type', format_type(a.atttypid, a.atttypmod),
          'link', (
            select jsonb_build_object('table', l.ref_table, 'column', l.ref_column)
            from public.report_link(c.oid, a.attname::text) l)
        ) order by a.attnum), '[]'::jsonb)
        from pg_attribute a
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
          and not public.report_column_hidden(a.attname::text)
      )
    ) as t
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
      and public.report_table_allowed(c.relname::text)
  ) tables;
  return result;
end;
$$;
revoke all on function public.report_builder_schema() from public, anon;
grant execute on function public.report_builder_schema() to authenticated, service_role;

-- Runs a report described as JSON:
-- {
--   "table": "registrations",
--   "columns": [
--     {"field": "status"},
--     {"field": "participant_id.last_name", "label": "Last name"},
--     {"field": "created_at", "bucket": "month"},
--     {"field": "*", "agg": "count", "label": "Registrations"},
--     {"field": "subtotal_cents", "agg": "sum"}
--   ],
--   "filters": [{"field": "status", "op": "eq", "value": "confirmed"}],
--   "sort": [{"column": 3, "dir": "desc"}],
--   "limit": 500
-- }
-- A field is a column of the table, or "<link column>.<column>" for a column
-- of the table a link column points to. When any column has "agg", the other
-- columns are grouped. Sort refers to output columns by position.
-- Returns {"columns": [{"label", "type"}], "rows": [[...]], "truncated", "sql"}.
create or replace function public.run_custom_report(p_spec jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set statement_timeout = '20s'
as $$
declare
  base_table text := p_spec->>'table';
  base_oid oid;
  joins text := '';
  join_aliases jsonb := '{}'::jsonb;
  select_list text[] := '{}';
  group_list text[] := '{}';
  where_list text[] := '{}';
  order_list text[] := '{}';
  out_columns jsonb := '[]'::jsonb;
  has_agg boolean := false;
  col jsonb;
  flt jsonb;
  srt jsonb;
  expr text;
  ftype text;
  agg text;
  bucket text;
  col_label text;
  op text;
  val text;
  idx integer := 0;
  pos integer;
  max_rows integer := least(greatest(coalesce((p_spec->>'limit')::integer, 500), 1), 5000);
  query text;
  inner_query text;
  result_rows jsonb;
  row_count integer;
  resolved record;
  value_list text;
begin
  if not public.has_staff_permission('report_builder') then
    raise exception 'You do not have permission to use the custom report builder.' using errcode = '42501';
  end if;

  select c.oid into base_oid
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = base_table and c.relkind in ('r', 'p', 'v', 'm');
  if base_oid is null or not public.report_table_allowed(base_table) then
    raise exception 'Choose a table to report on.';
  end if;

  if jsonb_typeof(p_spec->'columns') <> 'array' or jsonb_array_length(p_spec->'columns') = 0 then
    raise exception 'Choose at least one column.';
  end if;
  if jsonb_array_length(p_spec->'columns') > 40 then
    raise exception 'A report can have at most 40 columns.';
  end if;

  -- Resolves a field to a SQL expression and its type, adding a join for linked
  -- columns. Done inline in a loop over every field the spec mentions.
  for col in
    select value from jsonb_array_elements(p_spec->'columns')
    union all select value from jsonb_array_elements(coalesce(p_spec->'filters', '[]'::jsonb))
  loop
    if col->>'field' is null or col->>'field' = '*' or position('.' in col->>'field') = 0 then
      continue;
    end if;
    declare
      link_col text := split_part(col->>'field', '.', 1);
      jalias text;
      ref_table text;
      ref_col text;
      ref_oid oid;
    begin
      if join_aliases ? link_col then
        continue;
      end if;
      if not public.report_column_hidden(link_col) then
        select l.ref_table, l.ref_column, l.ref_oid into ref_table, ref_col, ref_oid
        from public.report_link(base_oid, link_col) l;
      end if;
      if ref_table is null or not public.report_table_allowed(ref_table) then
        raise exception 'Unknown linked column: %', col->>'field';
      end if;
      jalias := 'j' || (select count(*) from jsonb_object_keys(join_aliases));
      join_aliases := join_aliases || jsonb_build_object(link_col,
        jsonb_build_object('jalias', jalias, 'oid', ref_oid::text, 'table', ref_table));
      joins := joins || format(' left join public.%I %s on %s.%I = t0.%I', ref_table, jalias, jalias, ref_col, link_col);
    end;
  end loop;

  -- Columns.
  for col in select value from jsonb_array_elements(p_spec->'columns') loop
    agg := lower(coalesce(col->>'agg', ''));
    bucket := lower(coalesce(col->>'bucket', ''));
    col_label := nullif(trim(coalesce(col->>'label', '')), '');

    if col->>'field' = '*' then
      if agg <> 'count' then
        raise exception 'Use "*" only with a count.';
      end if;
      expr := 'count(*)';
      ftype := 'bigint';
      col_label := coalesce(col_label, 'Count');
    else
      select r.expr, r.ftype into resolved
      from public.report_resolve_field(base_oid, join_aliases, col->>'field') r;
      expr := resolved.expr;
      ftype := resolved.ftype;

      if bucket <> '' then
        if bucket not in ('day', 'week', 'month', 'quarter', 'year') then
          raise exception 'Unknown date grouping: %', bucket;
        end if;
        if ftype not like 'timestamp%' and ftype <> 'date' then
          raise exception '% is not a date, so it cannot be grouped by %.', col->>'field', bucket;
        end if;
        expr := format('date_trunc(%L, %s)::date', bucket, expr);
        ftype := 'date';
      end if;

      if agg <> '' then
        if agg not in ('count', 'count_distinct', 'sum', 'avg', 'min', 'max') then
          raise exception 'Unknown total: %', agg;
        end if;
        if agg in ('sum', 'avg') and ftype !~ '^(integer|bigint|smallint|numeric|real|double precision)' then
          raise exception '% is not a number, so it cannot be added up.', col->>'field';
        end if;
        expr := case agg
          when 'count' then format('count(%s)', expr)
          when 'count_distinct' then format('count(distinct %s)', expr)
          when 'avg' then format('round(avg(%s)::numeric, 2)', expr)
          else format('%s(%s)', agg, expr)
        end;
        if agg like 'count%' then ftype := 'bigint'; elsif agg = 'avg' then ftype := 'numeric'; end if;
      end if;
      col_label := coalesce(col_label, col->>'field' ||
        case when bucket <> '' then ' (' || bucket || ')' else '' end ||
        case when agg <> '' then ' (' || replace(agg, '_', ' ') || ')' else '' end);
    end if;

    if agg <> '' then
      has_agg := true;
    else
      group_list := group_list || expr;
    end if;
    select_list := select_list || format('%s as c%s', expr, idx);
    out_columns := out_columns || jsonb_build_object('label', col_label, 'type', ftype);
    idx := idx + 1;
  end loop;

  -- Filters (applied to rows before any totals).
  for flt in select value from jsonb_array_elements(coalesce(p_spec->'filters', '[]'::jsonb)) loop
    op := lower(coalesce(flt->>'op', 'eq'));
    val := flt->>'value';
    select r.expr, r.ftype into resolved
    from public.report_resolve_field(base_oid, join_aliases, flt->>'field') r;
    expr := resolved.expr;
    ftype := resolved.ftype;

    if op in ('eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains', 'not_contains', 'starts_with', 'in', 'last_days')
      and val is null then
      raise exception 'Enter a value for the filter on %.', flt->>'field';
    end if;

    where_list := where_list || case op
      when 'eq' then format('%s = %L::%s', expr, val, ftype)
      when 'neq' then format('%s is distinct from %L::%s', expr, val, ftype)
      when 'gt' then format('%s > %L::%s', expr, val, ftype)
      when 'gte' then format('%s >= %L::%s', expr, val, ftype)
      when 'lt' then format('%s < %L::%s', expr, val, ftype)
      when 'lte' then format('%s <= %L::%s', expr, val, ftype)
      when 'contains' then format('%s::text ilike %L', expr, '%' || val || '%')
      when 'not_contains' then format('coalesce(%s::text, '''') not ilike %L', expr, '%' || val || '%')
      when 'starts_with' then format('%s::text ilike %L', expr, val || '%')
      when 'is_empty' then format('(%s is null or %s::text = '''')', expr, expr)
      when 'not_empty' then format('(%s is not null and %s::text <> '''')', expr, expr)
      when 'is_true' then format('%s is true', expr)
      when 'is_false' then format('%s is not true', expr)
      when 'in' then format('%s::text = any(%L::text[])', expr,
        (select array_agg(trim(v)) from unnest(string_to_array(val, ',')) v where trim(v) <> ''))
      when 'last_days' then format('%s >= now() - make_interval(days => %s)', expr, val::integer)
      else null
    end;
    if where_list[array_length(where_list, 1)] is null then
      raise exception 'Unknown filter: %', op;
    end if;
  end loop;

  -- Sort by output column position.
  for srt in select value from jsonb_array_elements(coalesce(p_spec->'sort', '[]'::jsonb)) loop
    pos := (srt->>'column')::integer;
    if pos is null or pos < 0 or pos >= idx then
      raise exception 'Sort column is out of range.';
    end if;
    order_list := order_list || format('c%s %s nulls last', pos,
      case when lower(coalesce(srt->>'dir', 'asc')) = 'desc' then 'desc' else 'asc' end);
  end loop;

  inner_query := format('select %s from public.%I t0%s', array_to_string(select_list, ', '), base_table, joins);
  if array_length(where_list, 1) > 0 then
    inner_query := inner_query || ' where ' || array_to_string(where_list, ' and ');
  end if;
  if has_agg and array_length(group_list, 1) > 0 then
    inner_query := inner_query || ' group by ' || array_to_string(group_list, ', ');
  elsif not has_agg then
    -- no grouping
    null;
  end if;
  if array_length(order_list, 1) > 0 then
    inner_query := inner_query || ' order by ' || array_to_string(order_list, ', ');
  end if;
  inner_query := inner_query || format(' limit %s', max_rows + 1);

  query := format(
    'select coalesce(jsonb_agg(jsonb_build_array(%s) order by q.__n), ''[]''::jsonb), count(*)::integer
     from (select row_number() over () as __n, s.* from (%s) s) q',
    (select string_agg(format('q.c%s', i), ', ' order by i) from generate_series(0, idx - 1) i),
    inner_query);

  begin
    execute query into result_rows, row_count;
  exception
    when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
      or numeric_value_out_of_range or invalid_parameter_value then
      raise exception 'A filter value does not fit its column: %', sqlerrm;
    when query_canceled then
      raise exception 'The report took too long. Add filters or fewer columns and try again.';
  end;

  if row_count > max_rows then
    result_rows := result_rows - max_rows;
  end if;

  return jsonb_build_object(
    'columns', out_columns,
    'rows', result_rows,
    'truncated', row_count > max_rows,
    'limit', max_rows,
    'sql', inner_query);
end;
$$;

-- Turns "column" or "link.column" into a qualified expression and its type,
-- refusing anything that is not a visible column.
create or replace function public.report_resolve_field(p_base oid, p_joins jsonb, p_field text)
returns table (expr text, ftype text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  rel oid := p_base;
  jalias text := 't0';
  colname text := p_field;
begin
  if p_field is null or p_field = '' then
    raise exception 'A column is missing a field.';
  end if;
  if position('.' in p_field) > 0 then
    if not p_joins ? split_part(p_field, '.', 1) then
      raise exception 'Unknown linked column: %', p_field;
    end if;
    rel := (p_joins->split_part(p_field, '.', 1)->>'oid')::oid;
    jalias := p_joins->split_part(p_field, '.', 1)->>'jalias';
    colname := split_part(p_field, '.', 2);
  end if;
  return query
    select format('%s.%I', jalias, a.attname), format_type(a.atttypid, a.atttypmod)
    from pg_attribute a
    where a.attrelid = rel and a.attname = colname and a.attnum > 0 and not a.attisdropped
      and not public.report_column_hidden(colname);
  if not found then
    raise exception 'Unknown column: %', p_field;
  end if;
end;
$$;
revoke all on function public.report_resolve_field(oid, jsonb, text) from public, anon, authenticated;

revoke all on function public.run_custom_report(jsonb) from public, anon;
grant execute on function public.run_custom_report(jsonb) to authenticated, service_role;

-- Saved reports.
create table public.saved_reports (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  description text,
  spec jsonb not null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.saved_reports enable row level security;

create policy "Report builders can read saved reports" on public.saved_reports
  for select to authenticated using (public.has_staff_permission('report_builder'));
create policy "Report builders can add saved reports" on public.saved_reports
  for insert to authenticated with check (public.has_staff_permission('report_builder'));
create policy "Report builders can change saved reports" on public.saved_reports
  for update to authenticated using (public.has_staff_permission('report_builder'))
  with check (public.has_staff_permission('report_builder'));
create policy "Report builders can delete saved reports" on public.saved_reports
  for delete to authenticated using (public.has_staff_permission('report_builder'));

grant select, insert, update, delete on public.saved_reports to authenticated;
grant all on public.saved_reports to service_role;

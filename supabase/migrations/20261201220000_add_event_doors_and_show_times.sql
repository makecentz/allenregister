-- Events: "Doors open" time, show start time (starts_at), and an optional end date.
alter table public.catalog_sessions
  add column if not exists doors_open_at timestamptz;

alter table public.catalog_sessions
  alter column ends_at drop not null;

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.catalog_sessions'::regclass
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%ends_at > starts_at%'
  loop
    execute format('alter table public.catalog_sessions drop constraint %I', constraint_name);
  end loop;
end
$$;

alter table public.catalog_sessions
  drop constraint if exists catalog_sessions_ends_after_start,
  drop constraint if exists catalog_sessions_doors_before_start;

alter table public.catalog_sessions
  add constraint catalog_sessions_ends_after_start
    check (ends_at is null or ends_at > starts_at),
  add constraint catalog_sessions_doors_before_start
    check (doors_open_at is null or doors_open_at <= starts_at);

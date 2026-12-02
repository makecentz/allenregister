-- Stand-ins for the parts of Supabase the migrations depend on, plus small
-- assertion helpers. Used only by scripts/test-db.sh against a throwaway
-- Postgres database. Never run this against a real Supabase project.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema auth;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  encrypted_password text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
grant select on auth.users to service_role;

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

-- Fails the run when two values differ.
create function tests.eq(actual anyelement, expected anyelement, label text)
returns void language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAILED: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok - %', label;
end $$;

-- Fails the run unless the statement raises an error matching `pattern`
-- (a case-insensitive regular expression).
create function tests.throws(statement text, pattern text, label text)
returns void language plpgsql as $$
begin
  execute statement;
  raise exception 'FAILED: % (expected an error matching "%")', label, pattern;
exception
  when others then
    if sqlerrm like 'FAILED:%' then raise; end if;
    if sqlerrm !~* pattern then
      raise exception 'FAILED: % (expected an error matching "%", got "%")', label, pattern, sqlerrm;
    end if;
    raise notice 'ok - %', label;
end $$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

-- Act as a signed-in user (psql: select tests.login('<uuid>'); set role authenticated;)
create function tests.login(user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', user_id::text, false),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, false),
         set_config('request.headers', '{}', false);
$$;
-- Act as server code using the service role key, optionally for a staff member.
create function tests.service_role(actor uuid default null) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', false),
         set_config('request.jwt.claims', '{"role":"service_role"}', false),
         set_config('request.headers', case when actor is null then '{}' else json_build_object('x-audit-actor', actor)::text end, false);
$$;
create function tests.logout() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', false),
         set_config('request.jwt.claims', '', false),
         set_config('request.headers', '{}', false);
$$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

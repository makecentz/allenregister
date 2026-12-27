-- Supabase refuses DELETE and UPDATE without a WHERE clause for calls made
-- through its API, even inside functions. Plain Postgres does not, so check
-- the source of every function here.
select tests.eq(
  (select string_agg(p.proname, ', ' order by p.proname) from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.prosrc ~* '\mdelete\s+from\s+[a-z_."]+\s*;'),
  null::text, 'no function deletes without a WHERE clause');
select tests.eq(to_regclass('public.demo_records') is null, true, 'the demo data table is gone');

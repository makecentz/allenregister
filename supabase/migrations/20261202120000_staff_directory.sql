-- Lets the super user see admins' names and emails, and find an account by
-- email, without the website needing the Supabase service role key.
-- Only the super user can call these; everyone else gets an error.

create or replace function public.staff_directory()
returns table (
  user_id uuid,
  role text,
  created_at timestamptz,
  email text,
  full_name text,
  permissions text[]
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_allens_lane_super_admin() then
    raise exception 'Only the super user can see the admin list.';
  end if;
  return query
  select
    r.user_id,
    r.role,
    r.created_at,
    u.email::text,
    nullif(p.full_name, ''),
    coalesce(
      (select array_agg(sp.permission order by sp.permission)
       from public.staff_permissions sp where sp.user_id = r.user_id),
      '{}'::text[]
    )
  from public.staff_roles r
  left join auth.users u on u.id = r.user_id
  left join public.profiles p on p.id = r.user_id
  order by r.created_at;
end;
$$;
revoke all on function public.staff_directory() from public, anon;
grant execute on function public.staff_directory() to authenticated;

create or replace function public.find_account_by_email(p_email text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  found uuid;
begin
  if auth.uid() is null or not public.is_allens_lane_super_admin() then
    raise exception 'Only the super user can look up accounts.';
  end if;
  select id into found
  from auth.users
  where lower(trim(email)) = lower(trim(p_email))
  order by created_at
  limit 1;
  return found;
end;
$$;
revoke all on function public.find_account_by_email(text) from public, anon;
grant execute on function public.find_account_by_email(text) to authenticated;

-- Lets the super user set a new password for an admin straight away, with
-- no email step. Only the super user can call it, only for accounts with
-- staff access. The password itself is never logged; the audit log records
-- who changed whose password and when (area "Admin accounts").

create extension if not exists pgcrypto with schema extensions;

create or replace function public.set_staff_password(p_user_id uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if auth.uid() is null or not public.is_allens_lane_super_admin() then
    raise exception 'Only the super user can set admin passwords.';
  end if;
  if not exists (select 1 from public.staff_roles where user_id = p_user_id) then
    raise exception 'That account is not an admin.';
  end if;
  if p_password is null or length(p_password) < 8 then
    raise exception 'Use a password of at least 8 characters.';
  end if;

  -- Supabase Auth stores bcrypt hashes, so the new password works at once.
  update auth.users
  set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
      updated_at = now()
  where id = p_user_id;
  if not found then
    raise exception 'That account was not found.';
  end if;

  insert into public.audit_log (actor_id, actor_kind, action, table_name, record_id, changes)
  values (auth.uid(), 'staff', 'update', 'staff_accounts', p_user_id::text,
    jsonb_build_object('password', 'set by the super user'));
end;
$$;
revoke all on function public.set_staff_password(uuid, text) from public, anon;
grant execute on function public.set_staff_password(uuid, text) to authenticated;

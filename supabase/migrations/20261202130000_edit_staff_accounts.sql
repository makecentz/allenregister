-- Lets the super user change a staff member's name and sign-in email, and
-- records password reset emails they send. Only the super user can call
-- these, only for accounts that have staff access, and every change is
-- written to the audit log (area "Admin accounts").

create or replace function public.update_staff_account(
  p_user_id uuid,
  p_full_name text,
  p_email text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  new_name text := trim(coalesce(p_full_name, ''));
  new_email text := lower(trim(coalesce(p_email, '')));
  old_name text;
  old_email text;
  diff jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or not public.is_allens_lane_super_admin() then
    raise exception 'Only the super user can change admin accounts.';
  end if;
  if not exists (select 1 from public.staff_roles where user_id = p_user_id) then
    raise exception 'That account is not an admin.';
  end if;
  if new_name = '' then
    raise exception 'Enter a name.';
  end if;
  if new_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address.';
  end if;

  select email into old_email from auth.users where id = p_user_id;
  if not found then
    raise exception 'That account was not found.';
  end if;
  select full_name into old_name from public.profiles where id = p_user_id;

  if new_name is distinct from coalesce(old_name, '') then
    insert into public.profiles (id, full_name) values (p_user_id, new_name)
    on conflict (id) do update set full_name = excluded.full_name, updated_at = now();
    diff := diff || jsonb_build_object('full_name', jsonb_build_array(old_name, new_name));
  end if;

  if new_email is distinct from lower(coalesce(old_email, '')) then
    if exists (select 1 from auth.users where lower(email) = new_email and id <> p_user_id) then
      raise exception 'Another account already uses %.', new_email;
    end if;
    update auth.users set email = new_email, updated_at = now() where id = p_user_id;
    -- Supabase keeps a copy of the email on the account's sign-in identity.
    if to_regclass('auth.identities') is not null then
      execute $q$
        update auth.identities
        set identity_data = jsonb_set(identity_data, '{email}', to_jsonb($1::text)), updated_at = now()
        where user_id = $2 and provider = 'email'
      $q$ using new_email, p_user_id;
    end if;
    diff := diff || jsonb_build_object('email', jsonb_build_array(old_email, new_email));
  end if;

  if diff <> '{}'::jsonb then
    insert into public.audit_log (actor_id, actor_kind, action, table_name, record_id, changes)
    values (auth.uid(), 'staff', 'update', 'staff_accounts', p_user_id::text, diff);
  end if;
end;
$$;
revoke all on function public.update_staff_account(uuid, text, text) from public, anon;
grant execute on function public.update_staff_account(uuid, text, text) to authenticated;

-- Returns the admin's email so the website can send them a password reset
-- link, and logs who asked for it.
create or replace function public.record_staff_password_reset(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  target_email text;
begin
  if auth.uid() is null or not public.is_allens_lane_super_admin() then
    raise exception 'Only the super user can reset admin passwords.';
  end if;
  if not exists (select 1 from public.staff_roles where user_id = p_user_id) then
    raise exception 'That account is not an admin.';
  end if;
  select email into target_email from auth.users where id = p_user_id;
  if target_email is null then
    raise exception 'That account has no email address.';
  end if;
  insert into public.audit_log (actor_id, actor_kind, action, table_name, record_id, changes)
  values (auth.uid(), 'staff', 'update', 'staff_accounts', p_user_id::text,
    jsonb_build_object('password_reset_email_sent_to', target_email));
  return target_email;
end;
$$;
revoke all on function public.record_staff_password_reset(uuid) from public, anon;
grant execute on function public.record_staff_password_reset(uuid) to authenticated;

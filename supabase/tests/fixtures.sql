-- Shared people for every test file.
--   customer A, customer B, the super user and an admin who has every
--   permission staff had before roles and permissions existed.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@example.test'),
  ('00000000-0000-0000-0000-0000000000cf', 'staff@example.test');
insert into public.staff_roles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000ad', 'super_admin'),
  ('00000000-0000-0000-0000-0000000000cf', 'admin');
insert into public.staff_permissions (user_id, permission)
select '00000000-0000-0000-0000-0000000000cf', key from public.staff_permission_types
where key not in ('scholarships', 'audit_log', 'mailer_settings');

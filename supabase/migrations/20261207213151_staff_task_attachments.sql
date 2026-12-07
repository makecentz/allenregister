-- Storage is provided by Supabase and is absent in the standalone Postgres tests.
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('staff-task-attachments', 'staff-task-attachments', false, 10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif'])
  on conflict (id) do update set public = false,
    file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  create policy "Staff can read task attachments"
    on storage.objects for select to authenticated
    using (bucket_id = 'staff-task-attachments' and (select public.is_allens_lane_staff()));

  create policy "Task editors can upload attachments"
    on storage.objects for insert to authenticated
    with check (
      bucket_id = 'staff-task-attachments'
      and (select public.is_allens_lane_staff())
      and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}--[^/]+$'
      and exists (
        select 1 from public.staff_tasks t
        where t.id::text = split_part(name, '/', 1)
          and ((select public.is_allens_lane_super_admin())
            or (select auth.uid()) in (t.created_by, t.responsible, t.accountable))
      )
    );
end
$$;

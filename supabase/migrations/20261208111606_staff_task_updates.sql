create table public.staff_task_updates (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.staff_tasks(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null default auth.uid(),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index staff_task_updates_thread_idx
  on public.staff_task_updates (task_id, created_at desc, id desc);

alter table public.staff_task_updates enable row level security;
revoke all on public.staff_task_updates from public, anon, authenticated;
grant select on public.staff_task_updates to authenticated;
grant insert (task_id, body) on public.staff_task_updates to authenticated;

create policy "Staff can read task updates"
  on public.staff_task_updates for select to authenticated
  using ((select public.is_allens_lane_staff()));

create policy "Staff can post as themselves on tasks"
  on public.staff_task_updates for insert to authenticated
  with check ((select public.is_allens_lane_staff()) and author_id = (select auth.uid()));

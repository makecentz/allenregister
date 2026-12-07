create table public.staff_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  notes text not null default '' check (char_length(notes) <= 2000),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  due_on date not null,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  responsible uuid references public.staff_roles(user_id) on delete set null,
  accountable uuid references public.staff_roles(user_id) on delete set null,
  consulted uuid references public.staff_roles(user_id) on delete set null,
  informed uuid references public.staff_roles(user_id) on delete set null,
  created_at timestamptz not null default now()
);

create index staff_tasks_due_idx on public.staff_tasks (due_on, id);
create index staff_tasks_responsible_idx on public.staff_tasks (responsible, due_on) where status <> 'done';
create index staff_tasks_accountable_idx on public.staff_tasks (accountable, due_on) where status <> 'done';

alter table public.staff_tasks enable row level security;
revoke all on public.staff_tasks from public, anon, authenticated;
grant select on public.staff_tasks to authenticated;
grant insert (title, notes, status, due_on, responsible, accountable, consulted, informed)
  on public.staff_tasks to authenticated;
grant update (title, notes, status, due_on, responsible, accountable, consulted, informed)
  on public.staff_tasks to authenticated;

create policy "Staff can read the task board"
  on public.staff_tasks for select to authenticated
  using ((select public.is_allens_lane_staff()));

create policy "Staff can create their own tasks"
  on public.staff_tasks for insert to authenticated
  with check ((select public.is_allens_lane_staff()) and created_by = (select auth.uid())
    and responsible is not null and accountable is not null);

create policy "Task owners and leads can update tasks"
  on public.staff_tasks for update to authenticated
  using ((select public.is_allens_lane_staff()) and (
    (select public.is_allens_lane_super_admin()) or
    (select auth.uid()) in (created_by, responsible, accountable)
  ))
  with check ((select public.is_allens_lane_staff()));

-- Staff roles are otherwise private. Return only the names needed by the
-- assignment picker, and only to existing staff.
create function public.staff_task_assignees()
returns table (id uuid, name text)
language sql stable security definer
set search_path = ''
as $$
  select r.user_id, coalesce(nullif(btrim(p.full_name), ''), 'Staff ' || left(r.user_id::text, 8))
  from public.staff_roles r
  left join public.profiles p on p.id = r.user_id
  where (select public.is_allens_lane_staff())
  order by 2, 1;
$$;
revoke all on function public.staff_task_assignees() from public, anon, authenticated;
grant execute on function public.staff_task_assignees() to authenticated;

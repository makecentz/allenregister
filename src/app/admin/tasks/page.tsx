import Link from "next/link";
import { redirect } from "next/navigation";
import { TaskAttachments } from "@/components/task-attachments";
import { loadStaffAccess } from "@/lib/staff-access";
import { taskDates, TASK_ROLES, TASK_STATUSES } from "@/lib/staff-tasks";
import { createClient } from "@/lib/supabase/server";
import { postStaffTaskUpdate, updateStaffTaskStatus } from "./actions";
import { taskHref, TASK_VIEWS, taskView } from "./task-links";
import { roles, TaskContext, TaskForm, type Assignee, type Task } from "./task-form";
import "./tasks.css";

export const instant = false;

const dateLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const updateTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York",
});
const fields = "id,title,notes,status,due_on,created_by,responsible,accountable,consulted,informed";
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const updatesPerPage = 40;

function taskDate(due: string) {
  return dateLabel.format(new Date(`${due}T00:00:00Z`));
}

function dueLabel(task: Task, today: string, weekAhead: string) {
  if (task.status === "done") return "";
  if (task.due_on < today) return "Overdue";
  if (task.due_on === today) return "Due today";
  if (task.due_on <= weekAhead) return "Due this week";
  return "";
}

export default async function StaffTasksPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; task?: string; q?: string; updates?: string; create?: string; message?: string; error?: string }>;
}) {
  const params = await searchParams;
  const view = taskView(params.view);
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const selectedId = typeof params.task === "string" && uuid.test(params.task) ? params.task : undefined;
  const updatesPage = Math.max(1, Math.min(10000, Number.parseInt(params.updates ?? "", 10) || 1));
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect(`/login?next=${encodeURIComponent(taskHref(view, query, selectedId))}`);
  const access = await loadStaffAccess(supabase, userId);
  if (!access) redirect("/admin");

  let taskQuery = supabase.from("staff_tasks").select(fields);
  taskQuery = view === "done" ? taskQuery.eq("status", "done") : taskQuery.neq("status", "done");
  if (view === "mine") taskQuery = taskQuery.or(roles.map((role) => `${role}.eq.${userId}`).join(","));
  if (query) taskQuery = taskQuery.ilike("title", `%${query.replace(/[\\%_]/g, "\\$&")}%`);

  const [{ data, error: taskError }, { data: staff, error: staffError }, directTask] = await Promise.all([
    taskQuery.order("due_on", { ascending: view !== "done" }).order("id").limit(201),
    supabase.rpc("staff_task_assignees"),
    selectedId ? supabase.from("staff_tasks").select(fields).eq("id", selectedId).maybeSingle() : null,
  ]);
  const assignees = (staff ?? []) as Assignee[];
  const names = new Map(assignees.map(({ id, name }) => [id, name]));
  const { today, weekAhead } = taskDates();
  const tasks = (data ?? []).slice(0, 200) as Task[];
  const task = (selectedId ? directTask?.data : tasks[0]) as Task | undefined;
  const offset = (updatesPage - 1) * updatesPerPage;
  const thread = task ? await supabase.from("staff_task_updates")
    .select("id,body,author_id,created_at").eq("task_id", task.id)
    .order("created_at", { ascending: false }).order("id", { ascending: false })
    .range(offset, offset + updatesPerPage) : null;
  const updates = (thread?.data ?? []).slice(0, updatesPerPage).reverse();
  const canEdit = task && (access.isSuperAdmin || [task.created_by, task.responsible, task.accountable].includes(userId));
  const taskForm = { assignees, userId, view, query, today };

  return (
    <main className="admin-page tasks-workspace">
      <Link className="tasks-back" href="/admin">← Dashboard</Link>
      <header className="tasks-header">
        <div><h1>Tasks &amp; reminders</h1><p>Assignments, deadlines, and updates in one place.</p></div>
        <Link className="button button-primary" href={taskHref(view, query, selectedId, { create: "yes" }) + "#new-task"}>New task</Link>
      </header>
      {params.message && <p className="success-message" role="status">{params.message}</p>}
      {params.error && <p className="form-error" role="alert">{params.error}</p>}
      {taskError || staffError || directTask?.error ? (
        <p className="form-error" role="alert">The task board couldn’t load. <Link href={taskHref(view, query, selectedId)}>Try again</Link>.</p>
      ) : <>
        {params.create === "yes" && <section className="tasks-create" id="new-task">
          <div className="tasks-detail-head"><h2>New task</h2><Link href={taskHref(view, query, selectedId)}>Cancel</Link></div>
          <TaskForm {...taskForm} />
        </section>}
        <div className="tasks-board">
          <aside className="tasks-rail" aria-label="Task list">
            <nav className="tasks-views" aria-label="Task views">
              {Object.entries(TASK_VIEWS).map(([value, label]) =>
                <Link key={value} aria-current={view === value ? "page" : undefined}
                  href={taskHref(taskView(value), query)}>{label}</Link>,
              )}
            </nav>
            <form className="tasks-search" action="/admin/tasks">
              <input type="hidden" name="view" value={view} />
              <label htmlFor="task-search">Find a task</label>
              <div><input id="task-search" name="q" type="search" placeholder="Search by title" maxLength={120} defaultValue={query} />
                <button className="button" type="submit">Search</button></div>
            </form>
            <div className="tasks-list-label">
              <span>{tasks.length}{(data?.length ?? 0) > 200 ? "+" : ""} {tasks.length === 1 ? "task" : "tasks"}</span>
              {query && <Link href={taskHref(view)}>Clear search</Link>}
            </div>
            {tasks.length ? <ul className="tasks-list">
              {tasks.map((item) => {
                const due = dueLabel(item, today, weekAhead);
                return <li key={item.id} id={`task-${item.id}`}>
                  <Link href={taskHref(view, query, item.id) + "#task-panel"} aria-current={task?.id === item.id ? "page" : undefined}>
                    <span className="tasks-list-title">{item.title}</span>
                    <span className="tasks-list-meta">
                      <span className="tasks-chip" data-status={item.status}>{TASK_STATUSES[item.status]}</span>
                      <time className="tasks-date" data-overdue={due === "Overdue" || undefined} dateTime={item.due_on}>{due || taskDate(item.due_on)}</time>
                    </span>
                  </Link>
                </li>;
              })}
            </ul> : <p className="tasks-empty">{query ? "No task titles match your search." : "No tasks in this view."}</p>}
          </aside>

          {task ? <article className="tasks-detail" id="task-panel" aria-labelledby="task-title">
            <header className="tasks-detail-header">
              <div className="tasks-detail-head">
                <h2 id="task-title">{task.title}</h2>
                <span className="tasks-chip" data-status={task.status}>{TASK_STATUSES[task.status]}</span>
              </div>
              <div className="tasks-detail-actions">
                <p className="tasks-date" data-overdue={dueLabel(task, today, weekAhead) === "Overdue" || undefined}>
                  {dueLabel(task, today, weekAhead) || "Due"} · <time dateTime={task.due_on}>{taskDate(task.due_on)}</time>
                </p>
                {canEdit && <form action={updateStaffTaskStatus}>
                  <TaskContext task={task.id} view={view} query={query} />
                  {task.status === "todo" && <button className="button" name="status" value="in_progress">Start task</button>}
                  <button className="button" name="status" value={task.status === "done" ? "todo" : "done"}>
                    {task.status === "done" ? "Reopen" : "Mark complete"}
                  </button>
                </form>}
              </div>
            </header>
            <section className="tasks-detail-section" aria-label="Task details">
              {task.notes && <p className="staff-task-notes">{task.notes}</p>}
              <dl className="staff-task-raci">
                {roles.map((role) => <div key={role}>
                  <dt>{TASK_ROLES[role]}</dt><dd>{names.get(task[role] ?? "") ?? "Unassigned"}</dd>
                </div>)}
              </dl>
              {canEdit && <details className="tasks-edit"><summary>Edit task</summary><TaskForm {...taskForm} task={task} /></details>}
              <TaskAttachments key={task.id} taskId={task.id} canUpload={Boolean(canEdit)} />
            </section>
            <section className="tasks-discussion" id="task-discussion" aria-labelledby="tasks-discussion-title">
              <h3 id="tasks-discussion-title">Discussion</h3>
              {thread?.error ? <p role="alert">Discussion couldn’t load. Refresh to try again.</p> : <>
                <div className="tasks-thread-nav">
                  {(thread?.data?.length ?? 0) > updatesPerPage && <Link href={taskHref(view, query, task.id, { updates: String(updatesPage + 1) }) + "#task-discussion"}>Older updates</Link>}
                  {updatesPage > 1 && <Link href={taskHref(view, query, task.id, { updates: String(updatesPage - 1) }) + "#task-discussion"}>Newer updates</Link>}
                </div>
                {updates.length ? <ol className="tasks-thread">
                  {updates.map((entry) => {
                    const name = names.get(entry.author_id ?? "") ?? "Former staff";
                    const initials = name.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
                    return <li key={entry.id}>
                      <span className="tasks-avatar" aria-hidden="true">{initials}</span>
                      <div>
                        <div className="tasks-update-meta"><strong>{name}</strong><time dateTime={entry.created_at}>{updateTime.format(new Date(entry.created_at))}</time></div>
                        <p>{entry.body}</p>
                      </div>
                    </li>;
                  })}
                </ol> : <p className="tasks-empty">No updates on this page yet.</p>}
                <form action={postStaffTaskUpdate} className="tasks-composer" key={task.id}>
                  <TaskContext task={task.id} view={view} query={query} />
                  <label htmlFor="task-update">Write an update</label>
                  <textarea id="task-update" name="body" rows={3} maxLength={2000} required />
                  <button className="button button-primary" type="submit">Post update</button>
                </form>
              </>}
            </section>
          </article> : <section className="tasks-detail tasks-no-selection">
            <h2>{selectedId ? "Task unavailable" : "No task selected"}</h2>
            <p>{selectedId ? "Choose another task from the list." : "Open another view or create a task to get started."}</p>
          </section>}
        </div>
      </>}
    </main>
  );
}

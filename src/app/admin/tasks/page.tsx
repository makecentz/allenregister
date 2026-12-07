import Link from "next/link";
import { redirect } from "next/navigation";
import { saveStaffTask } from "@/app/admin/tasks/actions";
import { TaskAttachments } from "@/components/task-attachments";
import { loadStaffAccess } from "@/lib/staff-access";
import { taskDates, TASK_ROLES, TASK_STATUSES } from "@/lib/staff-tasks";
import { createClient } from "@/lib/supabase/server";
import "./tasks.css";

export const instant = false;

type Role = keyof typeof TASK_ROLES;
type Assignee = { id: string; name: string };
type Task = Record<Role, string | null> & {
  id: string; title: string; notes: string; status: keyof typeof TASK_STATUSES;
  due_on: string; created_by: string | null;
};
const roles = Object.keys(TASK_ROLES) as Role[];
const dateLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

function TaskForm({ assignees, task, userId }: { assignees: Assignee[]; task?: Task; userId: string }) {
  return (
    <form action={saveStaffTask} className="admin-form staff-task-form">
      {task && <input name="id" type="hidden" value={task.id} />}
      <label>Task name<input name="title" required maxLength={120} defaultValue={task?.title} /></label>
      <div className="admin-form-grid">
        <label>Due date<input name="due_on" type="date" required defaultValue={task?.due_on} /></label>
        <label>Status
          <select name="status" defaultValue={task?.status ?? "todo"}>
            {Object.entries(TASK_STATUSES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className="admin-form-grid">
        {roles.map((role) => {
          const required = role === "responsible" || role === "accountable";
          return (
            <label key={role}>{TASK_ROLES[role]}
              <select name={role} required={required} defaultValue={task ? task[role] ?? "" : required ? userId : ""}>
                <option value="">{required ? "Select staff" : "Optional"}</option>
                {assignees.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          );
        })}
      </div>
      <label>Notes (optional)<textarea name="notes" rows={3} maxLength={2000} defaultValue={task?.notes} /></label>
      <button className="button button-primary" type="submit">{task ? "Save task" : "Create task"}</button>
    </form>
  );
}

export default async function StaffTasksPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; message?: string; error?: string }>;
}) {
  const { view, message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login?next=/admin/tasks");
  const access = await loadStaffAccess(supabase, userId);
  if (!access) redirect("/admin");

  const taskQuery = view === "done"
      ? supabase.from("staff_tasks").select("*").eq("status", "done")
      : supabase.from("staff_tasks").select("*").neq("status", "done");
  const [{ data, error: taskError }, { data: staff, error: staffError }] = await Promise.all([
    (view === "mine" ? taskQuery.or(roles.map((role) => `${role}.eq.${userId}`).join(",")) : taskQuery)
      .order("due_on", { ascending: view !== "done" }).order("id").limit(200),
    supabase.rpc("staff_task_assignees"),
  ]);
  const { today, weekAhead } = taskDates();
  const assignees = (staff ?? []) as Assignee[];
  const names = new Map(assignees.map(({ id, name }) => [id, name]));
  const tasks = (data ?? []) as Task[];

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div><h1>Tasks &amp; reminders</h1></div>
        <Link className="admin-home" href="/admin">Back to dashboard</Link>
      </header>
      {message && <p className="success-message" role="status">{message}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {taskError || staffError ? (
        <p className="form-error" role="alert">The task board could not load. Refresh to try again.</p>
      ) : (
        <>
          <details className="staff-task-create">
            <summary>Add a task</summary>
            <p>Responsible does the work. Accountable owns the outcome. Consulted gives input. Informed gets updates.</p>
            <p>Save the task first to add PDFs or images.</p>
            <TaskForm assignees={assignees} userId={userId} />
          </details>
          <nav className="staff-task-filters" aria-label="Task views">
            <Link className="button" aria-current={view !== "mine" && view !== "done" ? "page" : undefined} href="/admin/tasks">Open tasks</Link>
            <Link className="button" aria-current={view === "mine" ? "page" : undefined} href="/admin/tasks?view=mine">My assignments</Link>
            <Link className="button" aria-current={view === "done" ? "page" : undefined} href="/admin/tasks?view=done">Completed</Link>
          </nav>
          {!tasks.length && <p className="admin-empty">No tasks in this view.</p>}
          {tasks.map((task) => {
            const reminder = task.status === "done" ? "" :
              task.due_on < today ? "Overdue" : task.due_on === today ? "Due today" :
              task.due_on <= weekAhead ? "Due within 7 days" : "";
            const canEdit = access.isSuperAdmin || [task.created_by, task.responsible, task.accountable].includes(userId);
            return (
              <article className="staff-task" id={`task-${task.id}`} key={task.id}>
                <header><h2>{task.title}</h2><span>{TASK_STATUSES[task.status]}</span></header>
                <p className="staff-task-due">
                  <time dateTime={task.due_on}>{dateLabel.format(new Date(`${task.due_on}T00:00:00Z`))}</time>
                  {reminder && <strong data-overdue={reminder === "Overdue" || undefined}>{reminder}</strong>}
                </p>
                {task.notes && <p className="staff-task-notes">{task.notes}</p>}
                <dl className="staff-task-raci">
                  {roles.map((role) => (
                    <div key={role}><dt>{TASK_ROLES[role]}</dt><dd>{names.get(task[role] ?? "") ?? "Unassigned"}</dd></div>
                  ))}
                </dl>
                {canEdit && <details><summary>Edit task</summary><TaskForm assignees={assignees} task={task} userId={userId} /></details>}
                <TaskAttachments taskId={task.id} canUpload={canEdit} />
              </article>
            );
          })}
        </>
      )}
    </main>
  );
}

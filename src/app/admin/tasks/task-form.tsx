import { saveStaffTask } from "./actions";
import { TASK_ROLES, TASK_STATUSES } from "@/lib/staff-tasks";
import type { TaskView } from "./task-links";

type Role = keyof typeof TASK_ROLES;
export type Assignee = { id: string; name: string };
export type Task = Record<Role, string | null> & {
  id: string;
  title: string;
  notes: string;
  status: keyof typeof TASK_STATUSES;
  due_on: string;
  created_by: string | null;
};
export const roles = Object.keys(TASK_ROLES) as Role[];

export function TaskContext({ task, view, query }: { task?: string; view: TaskView; query: string }) {
  return <>
    {task && <input name="id" type="hidden" value={task} />}
    <input name="view" type="hidden" value={view} />
    <input name="q" type="hidden" value={query} />
  </>;
}

export function TaskForm({ assignees, task, userId, view, query, today }: {
  assignees: Assignee[]; task?: Task; userId: string; view: TaskView; query: string; today: string;
}) {
  return (
    <form action={saveStaffTask} className="admin-form staff-task-form">
      <TaskContext task={task?.id} view={view} query={query} />
      <label>Task name<input name="title" required maxLength={120} defaultValue={task?.title} /></label>
      <div className="admin-form-grid">
        <label>Due date<input name="due_on" type="date" required defaultValue={task?.due_on ?? today} /></label>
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
      <button className="button button-primary" type="submit">{task ? "Save changes" : "Create task"}</button>
    </form>
  );
}

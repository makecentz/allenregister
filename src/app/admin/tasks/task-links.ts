export const TASK_VIEWS = {
  mine: "My assignments",
  open: "Open tasks",
  done: "Completed",
} as const;

export type TaskView = keyof typeof TASK_VIEWS;

export function taskView(value: unknown): TaskView {
  return value === "mine" || value === "done" ? value : "open";
}

export function taskHref(view: TaskView, query = "", task?: string, params: Record<string, string> = {}) {
  const search = new URLSearchParams(params);
  if (view !== "open") search.set("view", view);
  if (query) search.set("q", query);
  if (task) search.set("task", task);
  return search.size ? `/admin/tasks?${search}` : "/admin/tasks";
}

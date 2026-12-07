export const TASK_STATUSES = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
} as const;

export const TASK_ROLES = {
  responsible: "Responsible",
  accountable: "Accountable",
  consulted: "Consulted",
  informed: "Informed",
} as const;

export function taskDates(now = new Date()) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(now);
  const horizon = new Date(`${today}T00:00:00Z`);
  horizon.setUTCDate(horizon.getUTCDate() + 7);
  return { today, weekAhead: horizon.toISOString().slice(0, 10) };
}

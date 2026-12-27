import { connection } from "next/server";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { loadStaffAccess } from "@/lib/staff-access";
import { taskDates } from "@/lib/staff-tasks";

// Request-scoped only. Permission checks on pages and mutations remain independent.
export const portalData = cache(async () => {
  // Task deadlines are relative to the current Philadelphia day, including during partial prefetches.
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;
  const access = user ? await loadStaffAccess(supabase, user.sub) : null;
  const { today, weekAhead } = taskDates();
  if (!access)
    return {
      access,
      user,
      supabase,
      today,
      tasks: [],
      dueCount: 0,
      overdue: null,
      upcoming: null,
      taskError: false,
    };
  const filter = `responsible.eq.${access.userId},accountable.eq.${access.userId}`;
  const reminders = () =>
    supabase.from("staff_tasks").select("id", { count: "exact", head: true }).neq("status", "done").or(filter);
  const [daily, overdue, upcoming] = await Promise.all([
    supabase
      .from("staff_tasks")
      .select("id,title,status,due_on", { count: "exact" })
      .neq("status", "done")
      .or(filter)
      .lte("due_on", today)
      .order("due_on")
      .order("title")
      .order("id")
      .limit(5),
    reminders().lt("due_on", today),
    reminders().gte("due_on", today).lte("due_on", weekAhead),
  ]);
  return {
    access,
    user,
    supabase,
    today,
    tasks: (daily.data ?? []) as PortalTask[],
    dueCount: daily.count ?? daily.data?.length ?? 0,
    overdue: overdue.count,
    upcoming: upcoming.count,
    taskError: !!daily.error,
  };
});

export type PortalTask = { id: string; title: string; due_on: string; status: "todo" | "in_progress" };

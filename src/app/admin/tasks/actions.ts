"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { loadStaffAccess } from "@/lib/staff-access";
import { createClient } from "@/lib/supabase/server";
import { TASK_STATUSES } from "@/lib/staff-tasks";
import { taskHref, taskView } from "./task-links";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function staffTaskRequest(formData: FormData) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/admin/tasks");
  if (!await loadStaffAccess(supabase, claims.claims.sub)) redirect("/admin");

  const field = (key: string) => String(formData.get(key) ?? "").trim();
  const view = taskView(field("view"));
  const query = field("q").slice(0, 120);
  const id = field("id");
  return { supabase, field, view, query, id,
    fail: (error: string) => redirect(taskHref(view, query, uuid.test(id) ? id : undefined, { error })),
  };
}

export async function saveStaffTask(formData: FormData) {
  const { supabase, field, view, query, id, fail } = await staffTaskRequest(formData);
  const title = field("title");
  const notes = field("notes");
  const status = field("status");
  const dueOn = field("due_on");
  const responsible = field("responsible");
  const accountable = field("accountable");
  const consulted = field("consulted") || null;
  const informed = field("informed") || null;
  const parsed = new Date(`${dueOn}T00:00:00Z`);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(dueOn) &&
    !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === dueOn;
  if (!title || title.length > 120 || notes.length > 2000 || !validDate ||
    !Object.hasOwn(TASK_STATUSES, status) || !uuid.test(responsible) ||
    !uuid.test(accountable) || [id, consulted, informed].some((value) => value && !uuid.test(value))) {
    fail("Enter a title, valid due date, status, and staff assignments.");
  }

  const task = { title, notes, status, due_on: dueOn, responsible, accountable, consulted, informed };
  const request = id ? supabase.from("staff_tasks").update(task).eq("id", id) : supabase.from("staff_tasks").insert(task);
  const { data, error } = await request.select("id").maybeSingle();
  if (error || !data) return fail("Could not save the task. Check the assignments and your access, then try again.");
  revalidatePath("/admin");
  revalidatePath("/admin/tasks");
  if (field("source") === "dashboard") redirect("/admin?message=Task+completed.#daily-tasks");
  const next = status === "done" ? "done" : view === "done" ? "open" : view;
  redirect(taskHref(next, id ? query : "", data.id, { message: id ? "Task updated." : "Task created." }));
}

export async function updateStaffTaskStatus(formData: FormData) {
  const { supabase, field, view, query, id, fail } = await staffTaskRequest(formData);
  const status = field("status");
  if (!uuid.test(id) || !Object.hasOwn(TASK_STATUSES, status)) fail("Choose a valid task and status.");
  const { data, error } = await supabase.from("staff_tasks").update({ status }).eq("id", id).select("id").maybeSingle();
  if (error || !data) fail("The task status could not be updated.");
  revalidatePath("/admin");
  revalidatePath("/admin/tasks");
  const next = status === "done" ? "done" : view === "done" ? "open" : view;
  redirect(taskHref(next, query, id, { message: "Status updated." }));
}

export async function postStaffTaskUpdate(formData: FormData) {
  const { supabase, field, view, query, id, fail } = await staffTaskRequest(formData);
  const body = field("body");
  if (!uuid.test(id) || !body || body.length > 2000) fail("Enter a task update of 2,000 characters or fewer.");
  const { error } = await supabase.from("staff_task_updates").insert({ task_id: id, body });
  if (error) fail("The update could not be posted. Try again.");
  revalidatePath("/admin/tasks");
  redirect(taskHref(view, query, id, { message: "Update posted." }) + "#task-discussion");
}

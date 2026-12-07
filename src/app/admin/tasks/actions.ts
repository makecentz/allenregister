"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { loadStaffAccess } from "@/lib/staff-access";
import { createClient } from "@/lib/supabase/server";
import { TASK_STATUSES } from "@/lib/staff-tasks";

function fail(message: string): never {
  redirect(`/admin/tasks?error=${encodeURIComponent(message)}`);
}

export async function saveStaffTask(formData: FormData) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/admin/tasks");
  if (!await loadStaffAccess(supabase, claims.claims.sub)) redirect("/admin");

  const field = (key: string) => String(formData.get(key) ?? "").trim();
  const id = field("id");
  const title = field("title");
  const notes = field("notes");
  const status = field("status");
  const dueOn = field("due_on");
  const responsible = field("responsible");
  const accountable = field("accountable");
  const consulted = field("consulted") || null;
  const informed = field("informed") || null;
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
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
  if (error || !data) fail("Could not save the task. Check the assignments and your access, then try again.");
  revalidatePath("/admin");
  revalidatePath("/admin/tasks");
  redirect(`/admin/tasks?message=${id ? "Task+updated." : "Task+created."}`);
}

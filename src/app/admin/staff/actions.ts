"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isPermission } from "@/lib/permissions";
import { requireSuperAdmin } from "@/lib/staff-access";
import { createAdminClient } from "@/lib/supabase/admin";

const BACK = "/admin/staff";

function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function go(key: "message" | "error", value: string): never {
  redirect(`${BACK}?${key}=${encodeURIComponent(value)}`);
}

function accessFrom(formData: FormData) {
  const role = text(formData, "role") === "super_admin" ? "super_admin" : "admin";
  const permissions = formData.getAll("permission").map(String).filter(isPermission);
  return { role, permissions };
}

// The database checks again that the caller is the super user, and the
// changes are written to the audit log under their name.
async function saveAccess(userId: string, formData: FormData, done: string) {
  const { supabase } = await requireSuperAdmin(BACK);
  const { role, permissions } = accessFrom(formData);
  if (role === "admin" && !permissions.length)
    go("error", "Choose at least one permission, or remove the person's access instead.");
  const { error } = await supabase.rpc("set_staff_access", {
    p_user_id: userId,
    p_role: role,
    p_permissions: permissions,
  });
  if (error) go("error", error.message);
  revalidatePath("/admin");
  revalidatePath(BACK);
  go("message", done);
}

export async function addAdmin(formData: FormData) {
  const email = text(formData, "email").toLowerCase();
  if (!email) go("error", "Enter the email address of an existing account.");
  const { userId: actorId } = await requireSuperAdmin(BACK);
  const admin = createAdminClient(actorId);
  let found: string | null = null;
  for (let page = 1; page <= 20 && !found; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) go("error", error.message);
    found = data.users.find((user) => user.email?.trim().toLowerCase() === email)?.id ?? null;
    if (data.users.length < 1000) break;
  }
  if (!found)
    go("error", "That email does not belong to an account yet. Ask them to sign up first, then add them here.");
  await saveAccess(found, formData, `${email} now has admin access.`);
}

export async function updateAdmin(formData: FormData) {
  const userId = text(formData, "userId");
  if (!userId) go("error", "Admin not found.");
  await saveAccess(userId, formData, "Admin access saved.");
}

export async function removeAdmin(formData: FormData) {
  const userId = text(formData, "userId");
  if (!userId) go("error", "Admin not found.");
  const { supabase } = await requireSuperAdmin(BACK);
  const { error } = await supabase.rpc("remove_staff_access", { p_user_id: userId });
  if (error) go("error", error.message);
  revalidatePath("/admin");
  revalidatePath(BACK);
  go("message", "Admin access removed.");
}

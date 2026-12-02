"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isPermission } from "@/lib/permissions";
import { requireSuperAdmin } from "@/lib/staff-access";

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
  const { supabase } = await requireSuperAdmin(BACK);
  const { data: found, error } = await supabase.rpc("find_account_by_email", { p_email: email });
  if (error)
    go(
      "error",
      `Could not look up that email. Run the latest database update (20261202120000_staff_directory.sql) in Supabase. (${error.message})`,
    );
  if (!found)
    go("error", "That email does not belong to an account yet. Ask them to sign up first, then add them here.");
  await saveAccess(found as string, formData, `${email} now has admin access.`);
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

const NEEDS_UPDATE = "Run the latest database update (20261202130000_edit_staff_accounts.sql) in Supabase.";

export async function updateAccount(formData: FormData) {
  const userId = text(formData, "userId");
  if (!userId) go("error", "Admin not found.");
  const { supabase } = await requireSuperAdmin(BACK);
  const { error } = await supabase.rpc("update_staff_account", {
    p_user_id: userId,
    p_full_name: text(formData, "fullName"),
    p_email: text(formData, "email"),
  });
  if (error)
    go("error", error.code === "PGRST202" ? NEEDS_UPDATE : error.message);
  revalidatePath(BACK);
  go("message", "Name and email saved. They sign in with the new email from now on.");
}

export async function sendAdminPasswordReset(formData: FormData) {
  const userId = text(formData, "userId");
  if (!userId) go("error", "Admin not found.");
  const { supabase } = await requireSuperAdmin(BACK);
  const { data: email, error } = await supabase.rpc("record_staff_password_reset", { p_user_id: userId });
  if (error)
    go("error", error.code === "PGRST202" ? NEEDS_UPDATE : error.message);
  const origin = (await headers()).get("origin") ?? "";
  const { error: sendError } = await supabase.auth.resetPasswordForEmail(String(email), {
    redirectTo: `${origin}/auth/confirm?next=/update-password`,
  });
  if (sendError) go("error", `The reset email could not be sent: ${sendError.message}`);
  go("message", `Password reset email sent to ${email}. The link lets them choose a new password.`);
}

export async function setAdminPassword(formData: FormData) {
  const userId = text(formData, "userId");
  if (!userId) go("error", "Admin not found.");
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) go("error", "Use a password of at least 8 characters.");
  const { supabase } = await requireSuperAdmin(BACK);
  const { error } = await supabase.rpc("set_staff_password", { p_user_id: userId, p_password: password });
  if (error)
    go(
      "error",
      error.code === "PGRST202"
        ? "Run the latest database update (20261202140000_set_staff_password.sql) in Supabase."
        : error.message,
    );
  go("message", "New password saved. They can sign in with it now.");
}

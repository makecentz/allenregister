"use server";

import { revalidatePath } from "next/cache";
import { requestPasswordReset } from "@/lib/password-reset";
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

export type AccountMatch = { id: string; name: string; email: string };

export async function searchAdminAccounts(input: string): Promise<AccountMatch[]> {
  const term = typeof input === "string" ? input.trim().toLowerCase().slice(0, 254) : "";
  if (term.length < 2) return [];
  const { supabase } = await requireSuperAdmin(BACK);
  // Reuse the permission-checked customer search. It also searches phone numbers,
  // guardians and secondary addresses, so only return matches on the login or name.
  const { data, error } = await supabase
    .rpc("find_customer_accounts", { p_search: term })
    .select("account_id,full_name,email,is_staff")
    .eq("is_staff", false);
  if (error || !Array.isArray(data)) throw new Error("Account search unavailable");
  const matches: AccountMatch[] = [];
  for (const row of data) {
    if (row.is_staff || !row.email || !row.account_id) continue;
    const email = row.email.trim().toLowerCase();
    const name = row.full_name?.trim() ?? "";
    if (email.includes(term) || name.toLowerCase().includes(term))
      matches.push({ id: row.account_id, name, email });
  }
  const rank = ({ email, name }: AccountMatch) =>
    email === term ? 0 : email.startsWith(term) ? 1 : name.toLowerCase().startsWith(term) ? 2 : 3;
  return matches.sort((a, b) => rank(a) - rank(b) || a.email.localeCompare(b.email)).slice(0, 7);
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
  const selectedId = text(formData, "selectedAccountId");
  if (selectedId && selectedId !== found)
    go("error", "This address has changed since you selected it. Please find the account again.");
  const { data: existingRole, error: roleError } = await supabase
    .from("staff_roles")
    .select("role")
    .eq("user_id", found)
    .maybeSingle();
  if (roleError) go("error", "Could not check current staff access. Please try again.");
  if (existingRole) go("error", "This account is already on staff. Use Change access under Current access.");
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
  const sent = await requestPasswordReset(supabase, String(email).trim().toLowerCase(), null, "staff").catch(
    () => "unavailable",
  );
  if (sent === "limited")
    go("error", "Several links have already been requested. Please wait before sending another.");
  if (sent !== "sent")
    go("error", "We couldn’t send the link. Ask them to use Forgot password on the sign-in page.");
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

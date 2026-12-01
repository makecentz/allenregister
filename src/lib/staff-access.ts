import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { can, isPermission, type Permission, type StaffAccess, type StaffRole } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const NO_ACCESS = "/admin?error=You+do+not+have+permission+to+use+that+part+of+the+staff+portal.";

/** The signed-in person's staff role and permissions, or null for non-staff. */
export async function loadStaffAccess(
  supabase: SupabaseClient,
  userId: string,
): Promise<StaffAccess | null> {
  const [{ data: role }, { data: grants }] = await Promise.all([
    supabase.from("staff_roles").select("role").eq("user_id", userId).maybeSingle(),
    supabase.from("staff_permissions").select("permission").eq("user_id", userId),
  ]);
  if (!role) return null;
  const staffRole: StaffRole = role.role === "super_admin" ? "super_admin" : "admin";
  return {
    userId,
    role: staffRole,
    isSuperAdmin: staffRole === "super_admin",
    permissions: (grants ?? []).map((grant) => String(grant.permission)).filter(isPermission),
  };
}

/**
 * For staff pages that already have a client and user: sends anyone without
 * one of the permissions back to the dashboard.
 */
export async function requirePagePermission(
  supabase: SupabaseClient,
  userId: string,
  permission: Permission | readonly Permission[],
) {
  const access = await loadStaffAccess(supabase, userId);
  if (!access) redirect("/admin");
  if (!can(access, permission)) redirect(NO_ACCESS);
  return access;
}

/**
 * For server actions, route handlers and pages: signs the person in if needed
 * and checks they have one of the permissions.
 */
export async function requireStaffPermission(
  permission: Permission | readonly Permission[],
  next: string,
) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const user = claims?.claims;
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  const access = await requirePagePermission(supabase, user.sub, permission);
  return {
    supabase,
    userId: user.sub as string,
    email: (user.email as string | undefined) ?? null,
    access,
  };
}

/** Only the super user can manage admins. */
export async function requireSuperAdmin(next: string) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const user = claims?.claims;
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  const access = await loadStaffAccess(supabase, user.sub);
  if (!access?.isSuperAdmin)
    redirect("/admin?error=Only+the+super+user+can+manage+admins.");
  return { supabase, userId: user.sub as string, access };
}

import { can, type Permission } from "@/lib/permissions";
import { requireStaffPermission } from "@/lib/staff-access";

/** For Mailer pages: staff with the Mailer permission (or the one given). */
export async function mailerPage(
  path: string,
  permission: Permission | readonly Permission[] = "mailer",
) {
  const { supabase, userId, email, access } = await requireStaffPermission(permission, path);
  return {
    supabase,
    userId,
    email,
    canManageSettings: can(access, "mailer_settings"),
  };
}

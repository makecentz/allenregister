import type { SupabaseClient } from "@supabase/supabase-js";
import { safeNextPath } from "@/lib/safe-next";

const DEFAULT_PATH = "/account";

/**
 * Where to send someone who just signed in. Anyone on their way to a specific
 * page goes there; otherwise staff go to the staff dashboard and everyone else
 * to their account. If the role can't be read, they go to their account.
 */
export async function afterSignInPath(
  supabase: SupabaseClient,
  userId: string,
  next?: string | null,
) {
  const path = safeNextPath(next, DEFAULT_PATH);
  if (path !== DEFAULT_PATH) return path;
  const { data: role } = await supabase
    .from("staff_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  return role ? "/admin" : DEFAULT_PATH;
}

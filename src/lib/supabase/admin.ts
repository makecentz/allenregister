import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client for trusted server code. Pass the signed-in staff
 * member's id as `actorId` when acting on their behalf, so the audit log
 * records who made the change instead of "system".
 */
export function createAdminClient(actorId?: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) throw new Error("Supabase admin access is not configured.");
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: actorId ? { headers: { "x-audit-actor": actorId } } : undefined,
  });
}

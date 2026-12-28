"use server";

import { loadStaffAccess } from "@/lib/staff-access";
import { createClient } from "@/lib/supabase/server";
import { readPins } from "./sidebar-pins";

/** Saves the signed-in person's own Programs pins. Returns whether they were saved. */
export async function saveSidebarPins(pins: string[]): Promise<boolean> {
  if (!Array.isArray(pins)) return false;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims || !(await loadStaffAccess(supabase, claims.claims.sub))) return false;
  const { error } = await supabase.auth.updateUser({ data: { sidebar_pins: readPins(pins) } });
  if (error) {
    console.error("Could not save sidebar pins:", error.message);
    return false;
  }
  // The portal reads metadata from the session token, so get one that has the new pins.
  const { error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError) console.error("Could not refresh the session after saving pins:", refreshError.message);
  return true;
}

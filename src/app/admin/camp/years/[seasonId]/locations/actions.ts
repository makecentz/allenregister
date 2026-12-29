"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  chartForWeek,
  cleanAssignments,
  locationConflicts,
  sameAssignments,
  type CampTimes,
  type LocationAssignments,
} from "@/lib/camp-locations";
import { requireStaffPermission } from "@/lib/staff-access";

export type SaveLocationsInput = {
  seasonId: string;
  /** Null for the summer chart. */
  weekId: string | null;
  assignments: LocationAssignments;
  /** Only sent with the summer chart. */
  times?: CampTimes;
  /** Drop this week's own chart and follow the summer chart again. */
  reset?: boolean;
};

// Saves the summer chart, or one week's own chart. A week saved with exactly
// the summer chart goes back to following it.
export async function saveCampLocations(input: SaveLocationsInput): Promise<{ error: string }> {
  const seasonId = String(input.seasonId);
  const weekId = input.weekId ? String(input.weekId) : null;
  const page = `/admin/camp/years/${encodeURIComponent(seasonId)}/locations`;
  const back = weekId ? `${page}?week=${encodeURIComponent(weekId)}` : page;
  const { supabase } = await requireStaffPermission("catalog", back);

  const assignments = cleanAssignments(input.assignments);
  if (locationConflicts(assignments).length)
    return { error: "Two age groups are in the same location at the same time." };
  const am = String(input.times?.am ?? "").trim();
  const pm = String(input.times?.pm ?? "").trim();
  if (!weekId && (!am || !pm || am.length > 100 || pm.length > 100))
    return { error: "Enter the AM and PM hours." };

  const { data: charts, error: loadError } = await supabase
    .from("camp_location_charts")
    .select("id,catalog_item_id,assignments")
    .eq("camp_season_id", seasonId);
  if (loadError) return { error: loadError.message };
  const summer = chartForWeek(charts ?? [], null).assignments;
  const existing = (charts ?? []).find((chart) => chart.catalog_item_id === weekId);
  const follow = weekId !== null && (input.reset || sameAssignments(assignments, summer));

  if (follow) {
    if (existing) {
      const { error } = await supabase.from("camp_location_charts").delete().eq("id", existing.id);
      if (error) return { error: error.message };
    }
  } else {
    const { error } = await supabase
      .from("camp_location_charts")
      .upsert(
        { camp_season_id: seasonId, catalog_item_id: weekId, assignments, updated_at: new Date().toISOString() },
        { onConflict: "camp_season_id,catalog_item_id" },
      );
    if (error) return { error: error.message };
  }
  if (!weekId) {
    const { error } = await supabase
      .from("camp_seasons")
      .update({ am_time_text: am, pm_time_text: pm, updated_at: new Date().toISOString() })
      .eq("id", seasonId);
    if (error) return { error: error.message };
  }

  revalidatePath(`/admin/camp/years/${seasonId}`, "layout");
  revalidatePath("/admin/attendance");
  const message = !weekId
    ? "Summer locations saved."
    : follow
      ? "This week follows the summer chart."
      : "Locations saved for this week only.";
  redirect(`${back}${weekId ? "&" : "?"}message=${encodeURIComponent(message)}`);
}

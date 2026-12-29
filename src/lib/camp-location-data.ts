import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_CAMP_TIMES, type CampTimes, type LocationChart } from "@/lib/camp-locations";

// A camp year's location charts and AM/PM hours. Falls back to nothing set
// and the default hours, so rosters and attendance never depend on them.
export async function loadCampLocations(supabase: SupabaseClient, seasonId: string) {
  const [{ data: charts }, { data: season }] = await Promise.all([
    supabase.from("camp_location_charts").select("catalog_item_id,assignments").eq("camp_season_id", seasonId),
    supabase.from("camp_seasons").select("am_time_text,pm_time_text").eq("id", seasonId).maybeSingle(),
  ]);
  const times: CampTimes = {
    am: season?.am_time_text ?? DEFAULT_CAMP_TIMES.am,
    pm: season?.pm_time_text ?? DEFAULT_CAMP_TIMES.pm,
  };
  return { charts: (charts ?? []) as LocationChart[], times };
}

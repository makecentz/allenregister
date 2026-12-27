import { readReportRows } from "@/lib/operations-report";
import { campSummaries } from "@/lib/camp-overview";
import type { createClient } from "@/lib/supabase/server";

// Reports permission is checked on the dashboard before requesting these totals.
// Only the aggregates leave the server. Fetch whole seasons even above API limits.
export async function loadCampOverview(supabase: Awaited<ReturnType<typeof createClient>>, today: string) {
  const [seasons, weeks, bookings] = await Promise.all([
    supabase.from("camp_seasons").select("id,year,status").throwOnError(),
    readReportRows((after) => {
      const query = supabase
        .from("catalog_items")
        .select("id,title,camp_season_id,starts_on,ends_on,status")
        .eq("item_type", "camp")
        .neq("status", "archived")
        .order("id")
        .limit(500);
      return (after ? query.gt("id", after) : query).throwOnError();
    }),
    readReportRows((after) => {
      const query = supabase
        .from("registrations")
        .select("id,catalog_item_id,participant_id,status,aftercare,catalog_items!inner(item_type)")
        .eq("catalog_items.item_type", "camp")
        .eq("status", "confirmed")
        .order("id")
        .limit(500);
      return (after ? query.gt("id", after) : query).throwOnError();
    }),
  ]);
  return campSummaries(today, seasons.data, weeks, bookings);
}

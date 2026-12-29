import type { SupabaseClient } from "@supabase/supabase-js";
import { CAMP_AGE_GROUPS } from "@/lib/camp";
import { loadCampLocations } from "@/lib/camp-location-data";
import { chartForWeek, groupLocations } from "@/lib/camp-locations";
import { buildRosters, type RosterSourceRow, type RosterWeek } from "@/lib/camp-roster";

type RegistrationRow = {
  id: string;
  status: string;
  aftercare: boolean;
  catalog_item_id: string;
  participant_id: string;
  participants: { first_name: string; last_name: string } | null;
};

// Loads the rosters for one camp year. Paid (confirmed) campers only, unless
// includeUnpaid is set.
export async function loadCampYearRosters(
  supabase: SupabaseClient,
  seasonId: string,
  filter: { weekId?: string; ageGroup?: string; includeUnpaid?: boolean; includeEmpty?: boolean },
) {
  const { charts, times } = await loadCampLocations(supabase, seasonId);
  const { data: weekRows } = await supabase
    .from("catalog_items")
    .select("id,title,starts_on,ends_on,status")
    .eq("item_type", "camp")
    .eq("camp_season_id", seasonId)
    .neq("status", "archived")
    .order("starts_on", { ascending: true, nullsFirst: false });
  const weeks = (weekRows ?? []) as RosterWeek[];
  if (!weeks.length) return { weeks, groups: [], times };
  const statuses = filter.includeUnpaid ? ["confirmed", "pending_payment", "draft"] : ["confirmed"];
  const { data: registrations } = await supabase
    .from("registrations")
    .select("id,status,aftercare,catalog_item_id,participant_id,participants(first_name,last_name)")
    .in("catalog_item_id", weeks.map((week) => week.id))
    .in("status", statuses);
  const { data: waitlist } = await supabase
    .from("waitlist_entries")
    .select("catalog_item_id,participant_id")
    .in("catalog_item_id", weeks.map((week) => week.id))
    .in("status", ["waiting", "offered"]);
  const waiting = (waitlist ?? []) as { catalog_item_id: string; participant_id: string }[];
  const regs = (registrations ?? []) as unknown as RegistrationRow[];
  const participantIds = [...new Set([...regs, ...waiting].map((row) => row.participant_id))];
  const { data: profiles } = participantIds.length
    ? await supabase
        .from("camper_profiles")
        .select("participant_id,age_group,guardian_name,guardian_phone")
        .in("participant_id", participantIds)
    : { data: [] };
  const profileById = new Map(
    ((profiles ?? []) as { participant_id: string; age_group: string | null; guardian_name: string | null; guardian_phone: string | null }[]).map(
      (profile) => [profile.participant_id, profile],
    ),
  );
  const rows: RosterSourceRow[] = regs.map((row) => {
    const profile = profileById.get(row.participant_id);
    return {
      registrationId: row.id,
      weekId: row.catalog_item_id,
      status: row.status,
      aftercare: row.aftercare,
      childFirstName: row.participants?.first_name ?? "",
      childLastName: row.participants?.last_name ?? "",
      ageGroup: profile?.age_group ?? null,
      parentName: profile?.guardian_name ?? null,
      parentPhone: profile?.guardian_phone ?? null,
    };
  });
  const groups = buildRosters(weeks, rows, CAMP_AGE_GROUPS, filter).map((group) => ({
    ...group,
    waiting: waiting.filter(
      (entry) =>
        entry.catalog_item_id === group.week.id &&
        (profileById.get(entry.participant_id)?.age_group ?? null) === group.ageGroup,
    ).length,
    locations: group.ageGroup
      ? groupLocations(chartForWeek(charts, group.week.id).assignments, group.ageGroup)
      : undefined,
  }));
  return { weeks, groups, times };
}

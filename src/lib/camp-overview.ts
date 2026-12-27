import { formatDateRange } from "@/lib/camp";

export type CampSeason = { id: string; year: number; status: string };
export type CampWeek = {
  id: string;
  title: string;
  starts_on: string | null;
  ends_on: string | null;
  camp_season_id: string | null;
  status: string;
};
export type CampBooking = {
  catalog_item_id: string;
  participant_id: string | null;
  status: string;
  aftercare: boolean;
};

function weekSummary(weeks: CampWeek[], today: string) {
  const dated = weeks
    .filter((week) => week.starts_on)
    .sort((a, b) => a.starts_on!.localeCompare(b.starts_on!));
  const current = dated.find((w) => w.starts_on! <= today && (w.ends_on ?? w.starts_on!) >= today);
  const starts = [...new Set(dated.map((week) => week.starts_on!))];
  if (current) {
    const number =
      current.title.match(/\bweek\s*#?\s*(\d+)\b/i)?.[1] || starts.indexOf(current.starts_on!) + 1;
    return { label: "Week " + number, description: formatDateRange(current.starts_on, current.ends_on) };
  }
  const next = starts.find((date) => date > today);
  if (next)
    return {
      label: next === starts[0] ? "Upcoming" : "On break",
      description: (next === starts[0] ? "Starts " : "Resumes ") + formatDateRange(next, null),
    };
  const end = dated
    .map((w) => w.ends_on || w.starts_on!)
    .sort()
    .at(-1);
  return end
    ? { label: "Ended", description: "Last day " + formatDateRange(end, null) }
    : { label: "Off season", description: "No weeks scheduled" };
}

// The camp year belongs to the week, not the day a family paid. Respect assigned
// seasons and use the start date for weeks that haven't been filed yet.
export function campSummaries(
  today: string,
  seasons: CampSeason[],
  weeks: CampWeek[],
  bookings: CampBooking[],
) {
  const current = Number(today.slice(0, 4));
  const byYear = new Map<number, CampWeek[]>([[current, []]]);
  const assigned = new Map<string, CampSeason>();
  for (const season of seasons) {
    assigned.set(season.id, season);
    if (season.status !== "archived") byYear.set(season.year, []);
  }
  for (const week of weeks) {
    if (week.status === "archived") continue;
    const season = week.camp_season_id ? assigned.get(week.camp_season_id) : undefined;
    if (season?.status === "archived") continue;
    const year = season?.year ?? Number(week.starts_on?.slice(0, 4));
    if (!Number.isInteger(year)) continue;
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year)!.push(week);
  }
  return [...byYear]
    .sort(([a], [b]) => a - b)
    .map(([year, list]) => {
      const ids = new Set(list.map((w) => w.id));
      const paid = bookings.filter((b) => b.status === "confirmed" && ids.has(b.catalog_item_id));
      const aftercare = paid.filter((b) => b.aftercare);
      const unique = (rows: CampBooking[]) => new Set(rows.map((r) => r.participant_id).filter(Boolean)).size;
      return {
        year,
        seasonId: seasons.find((s) => s.year === year && s.status !== "archived")?.id,
        campers: unique(paid),
        bookings: paid.length,
        bookedWeeks: new Set(paid.map((r) => r.catalog_item_id)).size,
        aftercare: unique(aftercare),
        careBookings: aftercare.length,
        week: weekSummary(list, today),
      };
    });
}
export type CampSummary = ReturnType<typeof campSummaries>[number];

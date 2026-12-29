// Where each camp age group is in the morning and in the afternoon. A camp
// year has one summer chart that fills in every week, and any week can have
// its own chart instead. Pure, so it can be unit tested.

import { CAMP_AGE_GROUPS } from "@/lib/camp";

// Keep the names the same as check_camp_location_chart() in the database.
export const CAMP_LOCATIONS = ["Theater", "Ceramics", "Studio 1", "Studio 2"];
export const CAMP_PERIODS = ["am", "pm"] as const;
export const CAMP_WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
export const DEFAULT_CAMP_TIMES: CampTimes = { am: "8:00 AM – 12:00 PM", pm: "1:00 PM – 4:00 PM" };

export type CampPeriod = (typeof CAMP_PERIODS)[number];
export type CampTimes = Record<CampPeriod, string>;
/** "5-6|am|1" (Monday is 1) to location name. */
export type LocationAssignments = Record<string, string>;
export type LocationChart = { catalog_item_id: string | null; assignments: LocationAssignments };
/** One group's locations, Monday to Friday. Null where none is set. */
export type GroupLocations = Record<CampPeriod, (string | null)[]>;

export const locationKey = (group: string, period: CampPeriod, weekday: number) => `${group}|${period}|${weekday}`;

/** Every box on the chart, in reading order. */
export function locationSlots() {
  return CAMP_AGE_GROUPS.flatMap((group) =>
    CAMP_PERIODS.flatMap((period) =>
      CAMP_WEEKDAYS.map((_, index) => ({ group, period, weekday: index + 1, key: locationKey(group, period, index + 1) })),
    ),
  );
}

/** Keeps only real boxes and real locations. */
export function cleanAssignments(value: unknown): LocationAssignments {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(
    locationSlots()
      .map(({ key }) => [key, source[key]] as const)
      .filter((entry): entry is readonly [string, string] => CAMP_LOCATIONS.includes(entry[1] as string)),
  );
}

export function sameAssignments(a: LocationAssignments, b: LocationAssignments) {
  return locationSlots().every(({ key }) => (a[key] ?? "") === (b[key] ?? ""));
}

/** The chart a week uses: its own if it has one, or else the summer chart. */
export function chartForWeek(charts: LocationChart[], weekId: string | null) {
  const own = weekId ? charts.find((chart) => chart.catalog_item_id === weekId) : undefined;
  const summer = charts.find((chart) => chart.catalog_item_id === null);
  return { assignments: cleanAssignments((own ?? summer)?.assignments), ownChart: Boolean(own) };
}

/** Boxes where two or more groups are in one location at the same time. */
export function locationConflicts(assignments: LocationAssignments) {
  const conflicts: { period: CampPeriod; weekday: number; location: string; groups: string[]; keys: string[] }[] = [];
  CAMP_WEEKDAYS.forEach((_, index) => {
    for (const period of CAMP_PERIODS) {
      for (const location of CAMP_LOCATIONS) {
        const groups = CAMP_AGE_GROUPS.filter((group) => assignments[locationKey(group, period, index + 1)] === location);
        if (groups.length > 1)
          conflicts.push({
            period,
            weekday: index + 1,
            location,
            groups,
            keys: groups.map((group) => locationKey(group, period, index + 1)),
          });
      }
    }
  });
  return conflicts;
}

export function missingLocations(assignments: LocationAssignments) {
  return locationSlots().filter(({ key }) => !assignments[key]).length;
}

export function groupLocations(assignments: LocationAssignments, group: string): GroupLocations {
  const days = (period: CampPeriod) =>
    CAMP_WEEKDAYS.map((_, index) => assignments[locationKey(group, period, index + 1)] ?? null);
  return { am: days("am"), pm: days("pm") };
}

/** Short text for one line of a table: the location, or what to look out for. */
export function locationSummary(days: (string | null)[]) {
  const missing = days.filter((day) => !day).length;
  if (missing === days.length) return "Not set";
  if (missing) return `${missing} day${missing === 1 ? "" : "s"} not set`;
  return new Set(days).size === 1 ? days[0]! : "Changes daily";
}

/** Monday 1 to Friday 5 for a "2027-06-14" date, or null at the weekend. */
export function campWeekday(date: string) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day >= 1 && day <= 5 ? day : null;
}

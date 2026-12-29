import { CAMP_WEEKDAYS, DEFAULT_CAMP_TIMES, type CampTimes, type GroupLocations } from "@/lib/camp-locations";

// Builds camp rosters: one group per camp week and age group, campers sorted
// by last name. Pure, so it can be unit tested.

export type RosterSourceRow = {
  registrationId: string;
  weekId: string;
  status: string;
  aftercare: boolean;
  childFirstName: string;
  childLastName: string;
  ageGroup: string | null;
  parentName: string | null;
  parentPhone: string | null;
};

export type RosterWeek = {
  id: string;
  title: string;
  starts_on: string | null;
  ends_on: string | null;
  status?: string;
};

export const CAMP_DAY_LABEL = "Mon – Fri";
export const CAMP_TIME_LABEL = "8:30 AM – 3:30 PM";

export type RosterGroup = {
  week: RosterWeek;
  ageGroup: string | null;
  campers: RosterSourceRow[];
  /** Families waiting for (or offered) a space, when loaded. */
  waiting?: number;
  /** Where the group is each morning and afternoon, when loaded. */
  locations?: GroupLocations;
};

export const NO_AGE_GROUP = "none";

export function rosterWeekLabel(title: string) {
  return title.replace(/^summer camp\s*/i, "").trim() || title;
}

export function ageGroupLabel(group: string | null) {
  return group ? `Ages ${group}` : "No age group yet";
}

export function buildRosters(
  weeks: RosterWeek[],
  rows: RosterSourceRow[],
  ageGroups: string[],
  filter: { weekId?: string; ageGroup?: string; includeEmpty?: boolean } = {},
): RosterGroup[] {
  const groups: RosterGroup[] = [];
  for (const week of weeks) {
    if (filter.weekId && filter.weekId !== week.id) continue;
    const inWeek = rows.filter((row) => row.weekId === week.id);
    const keys: (string | null)[] = [...ageGroups, null];
    for (const key of keys) {
      if (filter.ageGroup && filter.ageGroup !== (key ?? NO_AGE_GROUP)) continue;
      const campers = inWeek
        .filter((row) => (ageGroups.includes(row.ageGroup ?? "") ? row.ageGroup : null) === key)
        .sort((a, b) =>
          `${a.childLastName} ${a.childFirstName}`.localeCompare(`${b.childLastName} ${b.childFirstName}`),
        );
      // Age groups with nobody in them still show when asked (so staff can
      // print a blank sheet), but the "no age group" bucket only when used.
      if (campers.length || (filter.includeEmpty && key !== null)) groups.push({ week, ageGroup: key, campers });
    }
  }
  return groups;
}

// One CSV of the campers in the given groups, for the Export button.
export function rosterCsv(groups: RosterGroup[]) {
  const value = (text: string | null | undefined) => `"${String(text ?? "").replaceAll('"', '""')}"`;
  const lines = [
    ["Week", "Dates", "Age group", "Child's name", "Parent's name", "Parent's phone", "Aftercare", "Status",
      ...CAMP_WEEKDAYS.flatMap((day) => [`${day} AM location`, `${day} PM location`])].map(value).join(","),
  ];
  for (const group of groups) {
    for (const camper of group.campers) {
      lines.push(
        [
          rosterWeekLabel(group.week.title),
          [group.week.starts_on, group.week.ends_on].filter(Boolean).join(" to "),
          ageGroupLabel(group.ageGroup),
          `${camper.childFirstName} ${camper.childLastName}`.trim(),
          camper.parentName,
          camper.parentPhone,
          camper.aftercare ? "Yes" : "No",
          camper.status.replace("_", " "),
          ...CAMP_WEEKDAYS.flatMap((_, day) => [group.locations?.am[day], group.locations?.pm[day]]),
        ]
          .map(value)
          .join(","),
      );
    }
  }
  return lines.join("\n") + "\n";
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>'"]/g, (character) => `&#${character.charCodeAt(0)};`);

// The roster as an email: a heading line, then one row per camper.
export function rosterEmail(group: RosterGroup, dates: string, note: string, printUrl: string, times: CampTimes = DEFAULT_CAMP_TIMES) {
  const heading = `${rosterWeekLabel(group.week.title)} · ${dates} · ${ageGroupLabel(group.ageGroup)}`;
  const rows = group.campers.map((camper) => ({
    child: `${camper.childFirstName} ${camper.childLastName}`.trim(),
    parent: camper.parentName ?? "",
    phone: camper.parentPhone ?? "",
    note: camper.aftercare ? "Aftercare" : "",
  }));
  const places = group.locations
    ? ([["AM", times.am, group.locations.am], ["PM", times.pm, group.locations.pm]] as const)
    : [];
  const cell = 'style="border:1px solid #ccc;padding:6px 8px;text-align:left"';
  const html = [
    `<h2 style="font-family:Arial,sans-serif">Camp roster: ${escapeHtml(heading)}</h2>`,
    note ? `<p style="font-family:Arial,sans-serif">${escapeHtml(note).replace(/\n/g, "<br>")}</p>` : "",
    `<p style="font-family:Arial,sans-serif">${CAMP_TIME_LABEL}, ${CAMP_DAY_LABEL} · ${rows.length} camper${rows.length === 1 ? "" : "s"}</p>`,
    ...(places.length
      ? [
          `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px;margin-bottom:16px">`,
          `<tr><th ${cell}>Location</th>${CAMP_WEEKDAYS.map((day) => `<th ${cell}>${day}</th>`).join("")}</tr>`,
          ...places.map(
            ([label, time, days]) =>
              `<tr><th ${cell}>${label} (${escapeHtml(time)})</th>${days.map((day) => `<td ${cell}>${escapeHtml(day ?? "Not set")}</td>`).join("")}</tr>`,
          ),
          `</table>`,
        ]
      : []),
    `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">`,
    `<tr><th ${cell}>Child's name</th><th ${cell}>Parent's name</th><th ${cell}>Age group</th><th ${cell}>Parent's phone</th><th ${cell}>Note</th></tr>`,
    ...rows.map(
      (row) =>
        `<tr><td ${cell}>${escapeHtml(row.child)}</td><td ${cell}>${escapeHtml(row.parent)}</td><td ${cell}>${escapeHtml(ageGroupLabel(group.ageGroup))}</td><td ${cell}>${escapeHtml(row.phone)}</td><td ${cell}>${escapeHtml(row.note)}</td></tr>`,
    ),
    `</table>`,
    `<p style="font-family:Arial,sans-serif"><a href="${escapeHtml(printUrl)}">Open the printable sign-in sheet</a> (staff login required).</p>`,
  ].join("\n");
  const text = [
    `Camp roster: ${heading}`,
    ...(note ? [note] : []),
    `${CAMP_TIME_LABEL}, ${CAMP_DAY_LABEL} · ${rows.length} camper${rows.length === 1 ? "" : "s"}`,
    ...places.map(
      ([label, time, days]) =>
        `${label} location (${time}): ${days.map((day, index) => `${CAMP_WEEKDAYS[index]} ${day ?? "not set"}`).join(", ")}`,
    ),
    "",
    ...rows.map((row) => [row.child, row.parent, row.phone, row.note].filter(Boolean).join(" · ")),
    "",
    `Printable sign-in sheet: ${printUrl}`,
  ].join("\n");
  return { subject: `Camp roster: ${heading}`, html, text };
}

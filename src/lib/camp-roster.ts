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
    ["Week", "Dates", "Age group", "Child's name", "Parent's name", "Parent's phone", "Aftercare", "Status"].map(value).join(","),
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
        ]
          .map(value)
          .join(","),
      );
    }
  }
  return lines.join("\n") + "\n";
}

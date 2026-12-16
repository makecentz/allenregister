import { describe, expect, it } from "vitest";
import { buildRosters, rosterCsv, rosterEmail, rosterWeekLabel, type RosterSourceRow } from "@/lib/camp-roster";

const weeks = [
  { id: "w1", title: "Summer Camp Week 1", starts_on: "2027-06-14", ends_on: "2027-06-18" },
  { id: "w2", title: "Summer Camp Week 2", starts_on: "2027-06-21", ends_on: "2027-06-25" },
];
const row = (over: Partial<RosterSourceRow>): RosterSourceRow => ({
  registrationId: Math.random().toString(),
  weekId: "w1",
  status: "confirmed",
  aftercare: false,
  childFirstName: "A",
  childLastName: "Z",
  ageGroup: "9-10",
  parentName: "P",
  parentPhone: "215-555-0101",
  ...over,
});
const groups = ["5-6", "7-8", "9-10", "11-12"];

describe("buildRosters", () => {
  it("groups by week then age group and sorts by last name", () => {
    const rows = [
      row({ childLastName: "Orman" }),
      row({ childLastName: "Bauer" }),
      row({ ageGroup: "5-6", childLastName: "Kim" }),
      row({ weekId: "w2", ageGroup: null, childLastName: "Lee" }),
    ];
    const result = buildRosters(weeks, rows, groups);
    expect(result.map((g) => `${g.week.id}:${g.ageGroup}`)).toEqual(["w1:5-6", "w1:9-10", "w2:null"]);
    expect(result[1].campers.map((c) => c.childLastName)).toEqual(["Bauer", "Orman"]);
  });
  it("filters by week and age group", () => {
    const rows = [row({}), row({ weekId: "w2" }), row({ ageGroup: "7-8" })];
    expect(buildRosters(weeks, rows, groups, { weekId: "w2" })).toHaveLength(1);
    expect(buildRosters(weeks, rows, groups, { ageGroup: "7-8" })[0].campers).toHaveLength(1);
    expect(buildRosters(weeks, [row({ ageGroup: null })], groups, { ageGroup: "none" })).toHaveLength(1);
  });
  it("shortens week titles for the sheet header", () => {
    expect(rosterWeekLabel("Summer Camp Week 1")).toBe("Week 1");
  });
  it("can list empty age groups for each week, but not an empty no-age-group bucket", () => {
    const result = buildRosters(weeks, [row({})], groups, { includeEmpty: true });
    expect(result).toHaveLength(8);
    expect(result.find((group) => group.week.id === "w1" && group.ageGroup === "9-10")?.campers).toHaveLength(1);
    expect(result.some((group) => group.ageGroup === null)).toBe(false);
  });

  it("exports campers as CSV with quoted values", () => {
    const csv = rosterCsv(buildRosters(weeks, [row({ parentName: 'Pat "PJ" Doe', aftercare: true })], groups));
    const lines = csv.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('"Pat ""PJ"" Doe"');
    expect(lines[1]).toContain('"Week 1"');
    expect(lines[1]).toContain('"Yes"');
  });
  it("builds a roster email with escaped names and the print link", () => {
    const [group] = buildRosters(weeks, [row({ childFirstName: "<b>Al</b>", aftercare: true })], groups);
    const email = rosterEmail(group, "Jun 14 – Jun 18", "See you Monday", "https://x.test/print");
    expect(email.subject).toBe("Camp roster: Week 1 · Jun 14 – Jun 18 · Ages 9-10");
    expect(email.html).not.toContain("<b>Al</b>");
    expect(email.html).toContain("https://x.test/print");
    expect(email.text).toContain("See you Monday");
    expect(email.text).toContain("Aftercare");
  });
});

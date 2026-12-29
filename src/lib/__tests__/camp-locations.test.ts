import { describe, expect, it } from "vitest";
import {
  campWeekday,
  chartForWeek,
  cleanAssignments,
  groupLocations,
  locationConflicts,
  locationSummary,
  missingLocations,
} from "@/lib/camp-locations";
import { buildRosters, rosterCsv, rosterEmail } from "@/lib/camp-roster";

describe("camp locations", () => {
  it("uses a week's own chart, or else the summer chart", () => {
    const charts = [
      { catalog_item_id: null, assignments: { "5-6|am|1": "Theater" } },
      { catalog_item_id: "w2", assignments: { "5-6|am|1": "Studio 1" } },
    ];
    expect(chartForWeek(charts, "w1")).toEqual({ assignments: { "5-6|am|1": "Theater" }, ownChart: false });
    expect(chartForWeek(charts, "w2")).toEqual({ assignments: { "5-6|am|1": "Studio 1" }, ownChart: true });
    expect(chartForWeek([], "w1").assignments).toEqual({});
  });
  it("drops unknown boxes and locations", () => {
    expect(cleanAssignments({ "5-6|am|1": "Gym", "5-6|am|6": "Theater", "5-6|pm|5": "Ceramics" })).toEqual({ "5-6|pm|5": "Ceramics" });
    expect(cleanAssignments(null)).toEqual({});
  });
  it("finds double-bookings only at the same day and time", () => {
    expect(locationConflicts({ "5-6|am|1": "Theater", "7-8|pm|1": "Theater", "9-10|am|2": "Theater" })).toEqual([]);
    expect(locationConflicts({ "5-6|am|1": "Theater", "7-8|am|1": "Theater" })).toMatchObject([
      { period: "am", weekday: 1, location: "Theater", groups: ["5-6", "7-8"] },
    ]);
  });
  it("counts and summarizes what is set", () => {
    expect(missingLocations({ "5-6|am|1": "Theater" })).toBe(39);
    expect(locationSummary(Array(5).fill("Theater"))).toBe("Theater");
    expect(locationSummary(["Theater", "Ceramics", "Theater", "Theater", "Theater"])).toBe("Changes daily");
    expect(locationSummary(["Theater", null, "Theater", "Theater", "Theater"])).toBe("1 day not set");
    expect(locationSummary(Array(5).fill(null))).toBe("Not set");
  });
  it("reads the weekday from a date", () => {
    expect(campWeekday("2027-06-14")).toBe(1);
    expect(campWeekday("2027-06-18")).toBe(5);
    expect(campWeekday("2027-06-19")).toBeNull();
  });
  it("adds locations to the export and the roster email", () => {
    const [group] = buildRosters(
      [{ id: "w1", title: "Summer Camp Week 1", starts_on: "2027-06-14", ends_on: "2027-06-18" }],
      [{ registrationId: "r", weekId: "w1", status: "confirmed", aftercare: false, childFirstName: "A", childLastName: "Z", ageGroup: "5-6", parentName: null, parentPhone: null }],
      ["5-6"],
    );
    const located = { ...group, locations: groupLocations({ "5-6|am|1": "Theater", "5-6|pm|1": "Ceramics" }, "5-6") };
    const [head, line] = rosterCsv([located]).trim().split("\n");
    expect(head).toContain('"Mon AM location","Mon PM location","Tue AM location"');
    expect(line).toContain('"Theater","Ceramics",""');
    expect(line.split(",")).toHaveLength(head.split(",").length);
    const email = rosterEmail(located, "Jun 14", "", "https://x.test");
    expect(email.text).toContain("AM location (8:00 AM – 12:00 PM): Mon Theater, Tue not set");
    expect(email.html).toContain("Ceramics");
  });
});

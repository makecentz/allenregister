import { describe, it, expect } from "vitest";
import { campSummaries, type CampBooking, type CampWeek } from "@/lib/camp-overview";

const camp = { id: "summer", year: 2027, status: "published" };
const first: CampWeek = {
  id: "a",
  title: "Summer Camp Week 1",
  camp_season_id: camp.id,
  status: "published",
  starts_on: "2027-06-14",
  ends_on: "2027-06-18",
};
const second = {
  ...first,
  id: "b",
  title: "Paper sculpture",
  starts_on: "2027-06-21",
  ends_on: "2027-06-25",
};
const booking: CampBooking = {
  catalog_item_id: "a",
  participant_id: "one",
  status: "confirmed",
  aftercare: true,
};

describe("Camp dashboard", () => {
  it("counts each confirmed camper once for the year and all their weekly bookings", () => {
    const [result] = campSummaries(
      "2027-06-22",
      [camp],
      [second, first],
      [
        booking,
        { ...booking, catalog_item_id: "b" },
        { ...booking, participant_id: "two", aftercare: false },
        ...["draft", "cancelled", "pending_payment"].map((status) => ({
          ...booking,
          participant_id: status,
          status,
        })),
      ],
    );
    expect(result).toMatchObject({
      year: 2027,
      campers: 2,
      bookings: 3,
      bookedWeeks: 2,
      aftercare: 1,
      careBookings: 2,
      week: { label: "Week 2", description: "Jun 21 – Jun 25" },
    });
  });
  it("uses actual dates including boundaries, weekends, breaks and off-season", () => {
    const get = (day: string) => campSummaries(day, [camp], [first, second], [])[0].week;
    expect(get("2027-05-01")).toEqual({ label: "Upcoming", description: "Starts Jun 14" });
    expect(get("2027-06-14").label).toBe("Week 1");
    expect(get("2027-06-18").label).toBe("Week 1");
    expect(get("2027-06-19")).toEqual({ label: "On break", description: "Resumes Jun 21" });
    expect(get("2027-06-25").label).toBe("Week 2");
    expect(get("2027-06-26")).toEqual({ label: "Ended", description: "Last day Jun 25" });
  });
  it("separates next summer, unassigned weeks, missing dates and archived records", () => {
    const years = campSummaries(
      "2026-12-31",
      [camp, { ...camp, id: "old", year: 2025, status: "archived" }],
      [
        { ...first, camp_season_id: null },
        { ...second, status: "archived" },
        { ...first, id: "old", camp_season_id: "old" },
        { ...first, id: "orphan", camp_season_id: null, starts_on: null },
      ],
      ["a", "b", "old", "orphan"].map((catalog_item_id) => ({ ...booking, catalog_item_id })),
    );
    expect(years).toHaveLength(2);
    expect(years[0]).toMatchObject({ year: 2026, campers: 0, week: { label: "Off season" } });
    expect(years[1]).toMatchObject({ year: 2027, campers: 1, bookings: 1, week: { label: "Upcoming" } });
  });
  it("respects the week number in the offering title even if earlier weeks are missing", () => {
    expect(
      campSummaries("2027-06-21", [camp], [{ ...second, title: "Week #7 — Sculpture" }], [])[0].week.label,
    ).toBe("Week 7");
  });
});

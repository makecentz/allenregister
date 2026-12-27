import { describe, expect, it } from "vitest";
import { staffTools } from "@/app/admin/navigation";
import type { StaffAccess } from "@/lib/permissions";
import { recentSales, scheduleFor, weekFor } from "@/lib/portal-overview";

describe("Staff portal", () => {
  const staff: StaffAccess = {
    userId: "staff",
    role: "admin",
    permissions: ["customers"],
    isSuperAdmin: false,
  };
  it("only exposes tools for granted permissions", () => {
    expect(staffTools({ ...staff, permissions: [] })).toEqual([]);
    expect(staffTools(staff).map((tool) => tool.href)).toEqual(["/admin/customers"]);
    const inventory = staffTools({ ...staff, permissions: ["inventory_adjust"] }).map((tool) => tool.href);
    expect(inventory).toContain("/admin/inventory");
    expect(inventory).not.toContain("/admin/inventory/receive");
    expect(staffTools({ ...staff, permissions: ["reports"] }).map((tool) => tool.href)).toEqual(
      expect.arrayContaining(["/admin/financials", "/admin/reports"]),
    );
    expect(
      staffTools({ ...staff, isSuperAdmin: true, role: "super_admin" }).some((t) => t.href === "/admin/staff"),
    ).toBe(true);
  });

  it("uses Monday through Sunday and discards invalid date parameters", () => {
    const today = "2027-01-03";
    const week = weekFor(today);
    expect(week.days[0]).toBe("2026-12-28");
    expect(week.days[6]).toBe(today);
    for (const invalid of ["2026-02-30", "x", "2026-12-01,or", "2026-00-04"])
      expect(weekFor(today, invalid)).toEqual(week);
    expect(weekFor(today, "2027-01-06").days[0]).toBe("2027-01-04");
  });

  it("keeps 28 calendar days and splits sales at Philadelphia midnight, including DST", () => {
    const sales = recentSales("2027-03-15", [
      { created_at: "2027-03-14T04:59:59Z", cents: 1100 },
      { created_at: "2027-03-14T05:00:00Z", cents: 1500 },
      { created_at: "2027-03-15T03:59:00Z", cents: 50 },
      { created_at: "2027-03-15T04:00:00Z", cents: 2700 },
      { created_at: "2027-01-10T23:00:00Z", cents: 5000 },
    ]);
    expect(sales).toHaveLength(28);
    expect(sales.slice(-4).map((s) => s.cents)).toEqual([0, 1100, 1550, 2700]);
  });

  it("matches class meeting days, weekday camp weeks and actual event sessions", () => {
    const { days } = weekFor("2027-01-13");
    const item = {
      id: "1",
      title: "Clay",
      item_type: "class" as const,
      location: "Studio",
      starts_on: "2027-01-04",
      ends_on: "2027-01-31",
      metadata: { schedule_text: "Mondays and Wednesdays", time_text: "2:00 PM" },
    };
    const events = scheduleFor(
      days,
      [item, { ...item, id: "2", item_type: "camp" }, { ...item, id: "3", metadata: null }],
      [
        {
          id: "night",
          starts_at: "2027-01-14T01:30:00Z",
          location: "Theater",
          doors_open_at: null,
          catalog_items: { ...item, id: "4", item_type: "event" },
        },
        {
          id: "next",
          starts_at: "2027-01-18T12:30:00Z",
          location: null,
          doors_open_at: null,
          catalog_items: { ...item, id: "4", item_type: "event" },
        },
      ],
    );
    expect(events.filter((e) => e.type === "class").map((e) => e.day)).toEqual([days[0], days[2]]);
    expect(events.filter((e) => e.type === "camp")).toHaveLength(5);
    expect(events.filter((e) => e.type === "event").map((e) => e.day)).toEqual([days[2]]);
  });
});

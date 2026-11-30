import { afterEach, describe, expect, it, vi } from "vitest";
import { isMembershipActive } from "@/lib/membership-status";
import { incomeRangeLabel, isoDateFromToday, todayIsoDate } from "@/lib/scholarships";

describe("memberships", () => {
  afterEach(() => vi.useRealTimers());

  it("are active only while paid and not expired", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
    expect(isMembershipActive("active", "2027-01-01T00:00:00Z")).toBe(true);
    expect(isMembershipActive("active", "2026-11-30T00:00:00Z")).toBe(false);
    expect(isMembershipActive("cancelled", "2027-01-01T00:00:00Z")).toBe(false);
  });
});

describe("scholarship helpers", () => {
  afterEach(() => vi.useRealTimers());

  it("label income ranges for staff", () => {
    expect(incomeRangeLabel("under_35k")).toBe("Under $35,000");
    expect(incomeRangeLabel("unknown")).toBe("unknown");
  });

  it("work out dates from today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-30T12:00:00Z"));
    expect(todayIsoDate()).toBe("2026-12-30");
    expect(isoDateFromToday(3)).toBe("2027-01-02");
  });
});

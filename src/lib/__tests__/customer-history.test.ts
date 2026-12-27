import { describe, expect, it } from "vitest";
import { classHistory, memberStanding, parseBalance } from "@/lib/customer-history";

const today = "2026-12-27";
const old = (membership_expires_on: string) => ({ membership_level: "The Maker (Individual)", membership_expires_on });
const real = (expires_at: string, status = "active") => ({ status, expires_at, catalog_items: { title: "The Maker" } });

describe("member standing", () => {
  it("counts an unexpired old membership, through its last day", () => {
    expect(memberStanding([], old(today), today)).toEqual({ state: "member", plan: "The Maker (Individual)", until: today });
    expect(memberStanding([], old("2026-12-26"), today).state).toBe("past");
  });
  it("shows the real membership once an old one is converted", () => {
    expect(memberStanding([real("2099-05-01T23:59:59Z")], old("2099-05-01"), today).plan).toBe("The Maker");
  });
  it("prefers a current membership over a later cancelled one", () => {
    expect(memberStanding([real("2099-09-01T00:00:00Z", "cancelled"), real("2099-01-01T00:00:00Z")], null, today).until).toBe("2099-01-01");
  });
  it("handles people who never joined", () => {
    expect(memberStanding([], null, today).state).toBe("none");
  });
});

describe("class history", () => {
  it("puts old and new classes in one list, newest first", () => {
    const list = classHistory(
      [
        { id: "a", participant_id: "p", status: "confirmed", price_cents: 45000, aftercare: true, catalog_items: { title: "Week 1", item_type: "camp", starts_on: "2027-06-14", ends_on: "2027-06-18" } },
        { id: "b", participant_id: "p", status: "pending_payment", price_cents: 100, aftercare: false, catalog_items: null },
      ],
      [{ old_registration_id: 5, person_name: "Pat One", kind: "class", title: "Clay", session_name: "Fall 2025", starts_on: "2025-09-11", ends_on: "2025-10-09" }],
      new Map([["p", "Kit One"]]),
      today,
    );
    expect(list.map((entry) => [entry.title, entry.person, entry.kind, entry.status, entry.enrolled])).toEqual([
      ["Week 1 + aftercare", "Kit One", "Camp", "Enrolled", true],
      ["Clay", "Pat One", "Class", "Completed", true],
      ["Program", "Kit One", "Class", "pending payment", false],
    ]);
  });
});

describe("balance input", () => {
  it("reads dollars, credits and blanks, and rejects the rest", () => {
    expect(["$1,250.50", "-20", " ", "12.345", "abc"].map(parseBalance)).toEqual([125050, -2000, null, undefined, undefined]);
  });
});

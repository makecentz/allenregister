import { describe, expect, it } from "vitest";
import { eventExtras, runningTimeText, sessionAvailability, venueFor, type EventSession } from "@/lib/events";

const now = new Date("2026-12-10T12:00:00Z").getTime();
function session(overrides: Partial<EventSession> = {}): EventSession {
  return {
    id: "s1",
    starts_at: "2026-12-20T19:00:00Z",
    doors_open_at: null,
    ends_at: null,
    capacity: 100,
    location: null,
    ticket_types: [{ id: "t1", name: "General", description: null, price_cents: 1000, capacity: 80 }],
    ...overrides,
  };
}

describe("sessionAvailability", () => {
  it("is available with plenty left", () => {
    expect(sessionAvailability(session(), now)).toBe("available");
  });
  it("is selling fast when few are left", () => {
    expect(sessionAvailability(session({ ticket_types: [{ id: "t1", name: "G", description: null, price_cents: 0, capacity: 12 }] }), now)).toBe("selling_fast");
  });
  it("is sold out when every tier is at zero", () => {
    expect(sessionAvailability(session({ ticket_types: [{ id: "t1", name: "G", description: null, price_cents: 0, capacity: 0 }] }), now)).toBe("sold_out");
  });
  it("is off sale after the show or without tiers", () => {
    expect(sessionAvailability(session({ starts_at: "2026-12-01T19:00:00Z" }), now)).toBe("off_sale");
    expect(sessionAvailability(session({ ticket_types: [] }), now)).toBe("off_sale");
  });
  it("treats unlimited tiers as available", () => {
    expect(sessionAvailability(session({ ticket_types: [{ id: "t1", name: "G", description: null, price_cents: 0, capacity: null }] }), now)).toBe("available");
  });
});

describe("event extras", () => {
  it("reads running time and refund policy from metadata", () => {
    expect(eventExtras({ metadata: { running_time_minutes: 120, refund_policy: " Final sale ", presenter: "" } })).toEqual({
      presenter: null,
      runningTimeMinutes: 120,
      refundPolicy: "Final sale",
    });
    expect(runningTimeText(120)).toBe("120 minutes (2 hr)");
    expect(runningTimeText(45)).toBe("45 minutes");
  });
  it("adds the street address for the art center", () => {
    expect(venueFor({ location: "Allens Lane Art Center" }).address).toContain("Allens Lane");
    expect(venueFor({ location: "Cliveden" }).address).toBeNull();
  });
});

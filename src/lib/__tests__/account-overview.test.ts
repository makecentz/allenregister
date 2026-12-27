import { describe, it, expect } from "vitest";
import {
  accountReminders,
  householdCalendar,
  type Registration,
  type WalletTicket,
} from "@/lib/account-overview";
import { scheduleFor } from "@/lib/portal-overview";

const registration: Registration = {
  id: "r1",
  price_cents: 12000,
  status: "confirmed",
  created_at: "2027-01-01",
  participants: null,
  catalog_items: {
    id: "a",
    title: "Pottery",
    item_type: "class",
    location: "Studio",
    starts_on: "2027-04-14",
    ends_on: "2027-04-28",
    metadata: { schedule_text: "Wednesdays", time_text: "4:00 PM" },
  },
};
const ticket: WalletTicket = {
  id: "t1",
  status: "issued",
  ticket_types: {
    name: "General admission",
    catalog_sessions: {
      id: "evening",
      starts_at: "2027-04-15T01:00:00Z",
      ends_at: null,
      doors_open_at: null,
      location: "Theater",
      catalog_items: { id: "play", title: "The spring show", location: null },
    },
  },
};

describe("Household dashboard", () => {
  it("lists each confirmed class and ticketed event once, using the center’s date", () => {
    const calendar = householdCalendar(
      [registration, { ...registration, id: "r2" }],
      [ticket, { ...ticket, id: "t2" }],
    );
    expect(
      scheduleFor(["2027-04-14", "2027-04-15"], calendar.programs, calendar.sessions).map((e) => [
        e.day,
        e.title,
      ]),
    ).toEqual([
      ["2027-04-14", "Pottery"],
      ["2027-04-14", "The spring show"],
    ]);
  });
  it("omits unpaid, cancelled, undated and missing items", () => {
    expect(
      householdCalendar(
        [
          ...["draft", "pending_payment", "cancelled"].map((status) => ({ ...registration, status })),
          { ...registration, catalog_items: null },
          { ...registration, catalog_items: { ...registration.catalog_items!, starts_on: null } },
        ],
        [
          { ...ticket, status: "void" },
          { ...ticket, ticket_types: null },
        ],
      ),
    ).toEqual({ programs: [], sessions: [] });
  });
  it("links actionable reminders to the correct section without duplicates", () => {
    expect(accountReminders([registration], [{ status: "waiting" }], [{ status: "active" }])).toEqual([]);
    expect(
      accountReminders(
        [{ status: "draft" }, { status: "draft" }],
        [{ status: "offered" }],
        [{ status: "past_due" }],
      ).map((r) => r.href),
    ).toEqual(["#payment-plans", "#waitlists", "#registrations"]);
  });
});

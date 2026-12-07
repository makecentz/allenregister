import { expect, it } from "vitest";
import { pickFeaturedEvent, type PublicEvent } from "../events";

const now = Date.parse("2026-12-07T12:00:00Z");

function event(id: string, starts_at: string, featuredAt?: string): PublicEvent {
  return {
    id, slug: id, title: id, audience: null, short_description: null,
    description: null, location: null, image_path: null,
    metadata: featuredAt ? { featured_at: featuredAt } : null,
    sessions: [{ id, starts_at, ends_at: null, doors_open_at: null, capacity: null, location: null, ticket_types: [] }],
  };
}

it("uses the next upcoming event by default and skips events that have ended", () => {
  const past = event("past", "2026-12-05T18:00:00Z", "2026-12-06T12:00:00Z");
  const next = event("next", "2026-12-12T18:00:00Z");
  const later = event("later", "2026-12-20T18:00:00Z");
  expect(pickFeaturedEvent([past, later, next], now)?.event.id).toBe("next");
  expect(pickFeaturedEvent([past], now)).toBeNull();
});

it("uses the most recently featured upcoming event", () => {
  const next = event("next", "2026-12-12T18:00:00Z", "2026-12-05T12:00:00Z");
  const chosen = event("chosen", "2026-12-20T18:00:00Z", "2026-12-06T12:00:00Z");
  expect(pickFeaturedEvent([next, chosen], now)?.event.id).toBe("chosen");
});

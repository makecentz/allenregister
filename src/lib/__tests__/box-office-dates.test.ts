import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { getUpcomingEventDates } from "../box-office";

it("offers upcoming events without active tiers in the box office only", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-07T16:00:00Z"));
  try {
    const date = (id: string, starts_at: string, ends_at: string | null) => ({
      id, catalog_item_id: id, starts_at, ends_at, doors_open_at: null, location: null,
      catalog_items: { title: id, status: "published", location: null },
    });
    const sessions = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(), gte: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [
        date("ended", "2026-12-07T10:00:00Z", null),
        date("ongoing", "2026-12-05T10:00:00Z", "2026-12-08T16:00:00Z"),
        date("cabaret", "2026-12-20T19:00:00Z", null),
      ] }),
    };
    const tiers = {
      select: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue({ data: [] }),
    };
    const client = { from: (table: string) => table === "catalog_sessions" ? sessions : tiers } as unknown as SupabaseClient;

    const available = await getUpcomingEventDates(client, { includeUnticketed: true });
    expect(available.map(({ sessionId }) => sessionId)).toEqual(["ongoing", "cabaret"]);
    expect(await getUpcomingEventDates(client)).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

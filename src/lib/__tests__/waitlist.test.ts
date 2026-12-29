import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email", () => ({ sendTransactionalEmail: send, escapeEmailHtml: (value: string) => value }));
import { joinWaitlistIfFull, waitlistMessage } from "@/lib/waitlist";

const client = (reply: object) => ({ rpc: vi.fn().mockResolvedValue(reply) }) as unknown as SupabaseClient;
const entry = { itemId: "week", title: "Week 1", participantId: "kid" };

describe("joinWaitlistIfFull", () => {
  beforeEach(() => {
    send.mockReset();
  });

  it("emails the office only when someone new joins", async () => {
    expect(await joinWaitlistIfFull(client({ data: "waitlisted", error: null }), entry)).toEqual({ result: "waitlisted", error: null });
    await joinWaitlistIfFull(client({ data: "already_waiting", error: null }), entry);
    await joinWaitlistIfFull(client({ data: "open", error: null }), entry);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("keeps the family's place if the email fails", async () => {
    send.mockRejectedValue(new Error("down"));
    expect((await joinWaitlistIfFull(client({ data: "waitlisted", error: null }), entry)).result).toBe("waitlisted");
  });

  it("registers as before until the database update is run, but reports other errors", async () => {
    expect((await joinWaitlistIfFull(client({ data: null, error: { code: "PGRST202", message: "missing" } }), entry)).result).toBe("open");
    expect((await joinWaitlistIfFull(client({ data: null, error: { code: "P0001", message: "closed" } }), entry)).error).toBe("closed");
  });
});

it("tells families they were not charged", () => {
  expect(waitlistMessage(["Week 1"])).toContain("Week 1 is full, so we added you to the waitlist. You haven't been charged.");
  expect(waitlistMessage(["Week 1", "Week 2"], true)).toContain("Week 1, Week 2 are still full.");
});

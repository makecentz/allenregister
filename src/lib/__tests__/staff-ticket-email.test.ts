import { expect, it, vi } from "vitest";

const { adminClient, sendEmail } = vi.hoisted(() => ({
  adminClient: vi.fn(),
  sendEmail: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: adminClient }));
vi.mock("@/lib/email", async (load) => ({
  ...(await load<typeof import("@/lib/email")>()),
  sendTransactionalEmail: sendEmail,
}));

import { sendTicketCodesEmail } from "../box-office";

it("sends only the selected issued ticket to the buyer and reports provider failure", async () => {
  const order = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: {
      buyer_email: "buyer@example.com", status: "paid", staff_note: null,
    } }),
  };
  const ticket = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    then: (resolve: (value: unknown) => unknown) =>
      Promise.resolve(resolve({ data: [{ ticket_code: "SAMPLECODE", ticket_types: null }] })),
  };
  adminClient.mockReturnValue({ from: (table: string) => table === "tickets" ? ticket : order });
  sendEmail.mockResolvedValueOnce({ delivered: false });

  await expect(sendTicketCodesEmail("order-1", "Replacement", "ticket-1")).resolves.toBe("failed");
  expect(ticket.eq.mock.calls).toEqual([
    ["ticket_order_id", "order-1"], ["status", "issued"], ["id", "ticket-1"],
  ]);
  expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
    to: "buyer@example.com", text: expect.stringContaining("SAMPLECODE"),
  }));
});

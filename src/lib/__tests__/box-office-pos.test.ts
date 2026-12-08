import { beforeEach, expect, it, vi } from "vitest";

const { adminClient, sendEmail, sendTickets } = vi.hoisted(() => ({
  adminClient: vi.fn(), sendEmail: vi.fn(), sendTickets: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: adminClient }));
vi.mock("@/lib/box-office", () => ({ sendTicketCodesEmail: sendTickets }));
vi.mock("@/lib/email", async (load) => ({
  ...(await load<typeof import("@/lib/email")>()),
  sendTransactionalEmail: sendEmail,
}));

import { fulfillPosSale } from "../box-office-pos";

function fixture(accountId: string | null) {
  const query = {
    select: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn()
      .mockResolvedValueOnce({ data: { account_id: accountId, buyer_email: "buyer@example.com", buyer_name: "Test Buyer" } })
      .mockResolvedValueOnce({ data: { id: "order-1" } }),
  };
  const upsert = vi.fn().mockResolvedValue({ error: null });
  const generateLink = vi.fn().mockResolvedValue({
    data: { user: { id: "new-account" }, properties: { hashed_token: "example-hash" } },
  });
  adminClient.mockReturnValue({
    from: (table: string) => table === "profiles" ? { upsert } : query,
    auth: { admin: { generateLink } },
  });
  return { generateLink, query, upsert };
}

beforeEach(() => {
  vi.clearAllMocks();
  sendEmail.mockResolvedValue({ delivered: true });
  sendTickets.mockResolvedValue("sent");
});

it("links the new account and emails setup while honoring the invoice opt-out", async () => {
  const { generateLink, query, upsert } = fixture(null);
  await expect(fulfillPosSale("order-1", "https://register.example.com", false)).resolves.toEqual({
    account: true, invoice: null,
  });
  expect(generateLink).toHaveBeenCalledWith(expect.objectContaining({ type: "invite", email: "buyer@example.com" }));
  expect(query.update).toHaveBeenCalledWith({ account_id: "new-account" });
  expect(upsert).toHaveBeenCalledWith({ id: "new-account", full_name: "Test Buyer" }, expect.anything());
  expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining("token_hash=example-hash") }));
  expect(sendTickets).not.toHaveBeenCalled();
});

it("reuses a linked account and sends the requested invoice and tickets", async () => {
  const { generateLink, query } = fixture("existing-account");
  await expect(fulfillPosSale("order-1", "https://register.example.com", true)).resolves.toEqual({
    account: true, invoice: "sent",
  });
  expect(generateLink).not.toHaveBeenCalled();
  expect(query.update).not.toHaveBeenCalled();
  expect(sendEmail).not.toHaveBeenCalled();
  expect(sendTickets).toHaveBeenCalledWith("order-1", expect.any(String), undefined, true);
});

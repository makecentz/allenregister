import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    throw new Error("The database must not be touched for a rejected webhook.");
  },
}));

const { POST } = await import("@/app/api/stripe/webhook/route");

function webhookRequest(signature?: string) {
  return new Request("https://example.test/api/stripe/webhook", {
    method: "POST",
    headers: signature ? { "stripe-signature": signature } : {},
    body: JSON.stringify({ type: "checkout.session.completed" }),
  });
}

describe("Stripe webhook", () => {
  it("rejects calls without a Stripe signature", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test");
    const response = await POST(webhookRequest());
    expect(response.status).toBe(400);
  });

  it("rejects forged signatures, so nobody can fake a payment", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_dummy");
    const response = await POST(webhookRequest("t=1,v1=forged"));
    expect(response.status).toBe(400);
    expect(await response.text()).toBe("Invalid webhook signature");
  });

  it("refuses to run when the webhook secret is not set", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
    const response = await POST(webhookRequest("t=1,v1=anything"));
    expect(response.status).toBe(400);
  });
});

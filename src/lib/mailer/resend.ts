export type OutgoingEmail = {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  reply_to?: string;
  headers?: Record<string, string>;
  tags?: { name: string; value: string }[];
};

// Sends up to 100 emails in one call to Resend's batch endpoint. Returns the
// Resend id for each email, in the same order.
export async function sendResendBatch(emails: OutgoingEmail[], idempotencyKey: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("Resend is not configured (RESEND_API_KEY).");
  const response = await fetch("https://api.resend.com/emails/batch", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(emails),
  });
  const body = (await response.json().catch(() => null)) as
    | { data?: { id: string }[]; message?: string }
    | null;
  if (!response.ok || !body?.data)
    throw new Error(body?.message ?? `Resend refused the batch (${response.status}).`);
  return body.data.map((item) => item.id);
}

// One email (tests and confirmations), sent through the same account.
export async function sendResendEmail(email: OutgoingEmail) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("Resend is not configured (RESEND_API_KEY).");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(email),
  });
  const body = (await response.json().catch(() => null)) as { id?: string; message?: string } | null;
  if (!response.ok || !body?.id)
    throw new Error(body?.message ?? `Resend refused the email (${response.status}).`);
  return body.id;
}

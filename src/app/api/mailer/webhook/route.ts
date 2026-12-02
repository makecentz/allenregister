import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyResendSignature } from "@/lib/mailer/webhook-signature";

const EVENT_TYPES: Record<string, string> = {
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.delivery_delayed": "delivery_delayed",
  "email.opened": "opened",
  "email.clicked": "clicked",
  "email.bounced": "bounced",
  "email.complained": "complained",
};

// Resend reports what happened to each Mailer email. Receipts and other
// transactional emails are ignored because they are not in the Mailer queue.
export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return new NextResponse("Webhook is not configured", { status: 400 });
  const body = await request.text();
  const valid = verifyResendSignature({
    body,
    id: request.headers.get("svix-id"),
    timestamp: request.headers.get("svix-timestamp"),
    signature: request.headers.get("svix-signature"),
    secret,
  });
  if (!valid) return new NextResponse("Invalid signature", { status: 400 });

  let event: { type?: string; created_at?: string; data?: { email_id?: string; click?: { link?: string } } };
  try {
    event = JSON.parse(body);
  } catch {
    return new NextResponse("Invalid body", { status: 400 });
  }
  const type = EVENT_TYPES[event.type ?? ""];
  if (!type || !event.data?.email_id) return NextResponse.json({ ignored: true });
  const { error } = await createAdminClient().rpc("mailer_record_event", {
    p_event_id: request.headers.get("svix-id"),
    p_resend_id: event.data.email_id,
    p_type: type,
    p_link: event.data.click?.link ?? null,
    p_occurred_at: event.created_at ?? new Date().toISOString(),
  });
  if (error) return new NextResponse("Unable to record event", { status: 500 });
  return NextResponse.json({ received: true });
}

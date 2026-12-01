import { createHash } from "node:crypto";
import { sendTicketCodesEmail } from "@/lib/box-office";
import { createAdminClient } from "@/lib/supabase/admin";

// Strict on purpose: the address is also used in a PostgREST filter.
const EMAIL = /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;
const PER_EMAIL_PER_HOUR = 3;
const PER_REQUESTER_PER_HOUR = 10;
const MAX_ORDERS = 10;

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export type ResendResult = { ok: boolean; message: string };

export const RESEND_DONE =
  "If that email has tickets for upcoming events, we've just sent them again. Check your inbox (and spam folder) in a few minutes.";

/** Logs a request and says whether it is within the hourly limits. */
async function allowRequest(emailKey: string, requesterKey: string | null) {
  const admin = createAdminClient();
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const emailHash = hash(emailKey);
  const requesterHash = requesterKey ? hash(requesterKey) : null;
  const { count: byEmail } = await admin
    .from("ticket_resend_requests")
    .select("id", { count: "exact", head: true })
    .eq("email_hash", emailHash)
    .gte("created_at", since);
  const { count: byRequester } = requesterHash
    ? await admin
        .from("ticket_resend_requests")
        .select("id", { count: "exact", head: true })
        .eq("requester_hash", requesterHash)
        .gte("created_at", since)
    : { count: 0 };
  await admin.from("ticket_resend_requests").insert({ email_hash: emailHash, requester_hash: requesterHash });
  return {
    emailOk: (byEmail ?? 0) < PER_EMAIL_PER_HOUR,
    requesterOk: (byRequester ?? 0) < PER_REQUESTER_PER_HOUR,
  };
}

/** Paid orders for events that haven't happened yet, for an account and/or a box office email. */
async function upcomingOrderIds(accountId: string | null, email: string | null) {
  const admin = createAdminClient();
  const since = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
  const filters = [accountId ? `account_id.eq.${accountId}` : null, email ? `buyer_email.eq.${email}` : null].filter(Boolean);
  if (!filters.length) return [];
  const { data } = await admin
    .from("ticket_orders")
    .select("id,catalog_sessions!inner(starts_at)")
    .eq("status", "paid")
    .gte("catalog_sessions.starts_at", since)
    .or(filters.join(","))
    .order("created_at", { ascending: false })
    .limit(MAX_ORDERS);
  return (data ?? []).map((order) => order.id as string);
}

/**
 * Public "Resend my tickets": re-sends upcoming ticket emails to the address
 * on file. Always answers the same way so it can't be used to find out who
 * has an account or tickets.
 */
export async function resendTicketsByEmail(rawEmail: string, requester: string | null): Promise<ResendResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 320) return { ok: false, message: "Please enter a valid email address." };
  const { emailOk, requesterOk } = await allowRequest(email, requester);
  if (!requesterOk) return { ok: false, message: "Too many requests. Please wait a little while and try again." };
  if (!emailOk) return { ok: true, message: RESEND_DONE };
  const admin = createAdminClient();
  const { data: accountId } = await admin.rpc("account_id_for_email", { p_email: email });
  const orderIds = await upcomingOrderIds((accountId as string | null) ?? null, email);
  for (const orderId of orderIds) {
    await sendTicketCodesEmail(orderId, "Here are your tickets again, as you asked. You can also open them any time from your Allens Lane account.").catch(() => undefined);
  }
  return { ok: true, message: RESEND_DONE };
}

/** Signed-in customers: email every upcoming order in their wallet to their account email. */
export async function resendTicketsForAccount(accountId: string): Promise<ResendResult> {
  const { emailOk } = await allowRequest(`account:${accountId}`, null);
  if (!emailOk) return { ok: false, message: "We've already resent your tickets a few times this hour. Please check your inbox and spam folder." };
  const orderIds = await upcomingOrderIds(accountId, null);
  if (!orderIds.length) return { ok: false, message: "You don't have tickets for any upcoming events." };
  for (const orderId of orderIds) {
    await sendTicketCodesEmail(orderId, "Here are your tickets again, as you asked.").catch(() => undefined);
  }
  return { ok: true, message: `We've emailed your tickets for ${orderIds.length === 1 ? "1 upcoming order" : `${orderIds.length} upcoming orders`} to the email on your account.` };
}

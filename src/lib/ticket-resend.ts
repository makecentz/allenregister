import { allowEmailRequest } from "@/lib/email-rate-limit";
import { sendTicketCodesEmail } from "@/lib/box-office";
import { createAdminClient } from "@/lib/supabase/admin";

// Strict on purpose: the address is also used in a PostgREST filter.
const EMAIL = /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;
const MAX_ORDERS = 10;

export type ResendResult = { ok: boolean; message: string };

export const RESEND_DONE =
  "If that email has tickets for upcoming events, we've just sent them again. Check your inbox (and spam folder) in a few minutes.";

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
  const { emailOk, requesterOk } = await allowEmailRequest(email, requester);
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
  const { emailOk } = await allowEmailRequest(`account:${accountId}`, null);
  if (!emailOk) return { ok: false, message: "We've already resent your tickets a few times this hour. Please check your inbox and spam folder." };
  const orderIds = await upcomingOrderIds(accountId, null);
  if (!orderIds.length) return { ok: false, message: "You don't have tickets for any upcoming events." };
  for (const orderId of orderIds) {
    await sendTicketCodesEmail(orderId, "Here are your tickets again, as you asked.").catch(() => undefined);
  }
  return { ok: true, message: `We've emailed your tickets for ${orderIds.length === 1 ? "1 upcoming order" : `${orderIds.length} upcoming orders`} to the email on your account.` };
}

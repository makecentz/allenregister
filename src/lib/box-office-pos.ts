import { sendTicketCodesEmail } from "@/lib/box-office";
import { escapeEmailHtml, sendTransactionalEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

async function setUpAccount(orderId: string, origin: string, actorId?: string) {
  const admin = createAdminClient(actorId);
  const { data: order } = await admin.from("ticket_orders")
    .select("account_id,buyer_email,buyer_name,created_at")
    .eq("id", orderId).eq("sales_channel", "box_office").eq("status", "paid").maybeSingle();
  if (!order?.buyer_email) return false;
  if (order.account_id) return true;

  const setup = new URL("/auth/confirm", origin);
  setup.searchParams.set("type", "invite");
  setup.searchParams.set("next", "/update-password");
  const { data, error } = await admin.auth.admin.generateLink({
    type: "invite",
    email: order.buyer_email,
    options: { data: { full_name: order.buyer_name, pos_account_consent_at: order.created_at } },
  });
  if (error || !data.properties.hashed_token) return false;
  setup.searchParams.set("token_hash", data.properties.hashed_token);

  const [{ data: linked }, profile] = await Promise.all([
    admin.from("ticket_orders")
      .update({ account_id: data.user.id })
      .eq("id", orderId).eq("status", "paid").is("account_id", null)
      .select("id").maybeSingle(),
    admin.from("profiles").upsert(
      { id: data.user.id, full_name: order.buyer_name ?? "" },
      { onConflict: "id", ignoreDuplicates: true },
    ),
  ]);
  if (!linked) return false;

  const url = setup.toString();
  const result = await sendTransactionalEmail({
    to: order.buyer_email,
    subject: "Set up your Allens Lane account",
    html: `<p>Your box office purchase is linked to your Allens Lane account.</p><p><a href="${escapeEmailHtml(url)}">Set your password</a> to sign in and see your tickets.</p>`,
    text: `Your box office purchase is linked to your Allens Lane account. Set your password to sign in and see your tickets: ${url}`,
  });
  return result.delivered && !profile.error;
}

/** Fulfillment runs only after the ticket order has been paid and issued. */
export async function fulfillPosSale(orderId: string, origin: string, emailInvoice: boolean, actorId?: string) {
  const [account, invoice] = await Promise.all([
    setUpAccount(orderId, origin, actorId).catch(() => false),
    emailInvoice
      ? sendTicketCodesEmail(orderId, "Thank you for your purchase at the Allens Lane box office.", undefined, true).catch(() => "failed")
      : null,
  ]);
  if (!account || (emailInvoice && invoice !== "sent")) {
    console.error("Mobile POS fulfillment incomplete", { orderId, account, invoice });
  }
  return { account, invoice };
}

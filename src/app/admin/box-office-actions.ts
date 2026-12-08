"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getUpcomingEventDates, sendTicketCodesEmail } from "@/lib/box-office";
import { fulfillPosSale } from "@/lib/box-office-pos";
import { getStripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Permission } from "@/lib/permissions";
import { requireStaffPermission } from "@/lib/staff-access";

function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

async function requireStaff(next: string, permission: Permission) {
  const { supabase, userId } = await requireStaffPermission(permission, next);
  return { supabase, userId };
}

function errorUrl(path: string, message: string) {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}error=${encodeURIComponent(message)}`;
}

export async function sellBoxOfficeTickets(formData: FormData) {
  const sessionId = text(formData, "sessionId");
  const mobile = text(formData, "mobilePos") === "yes";
  const emailInvoice = text(formData, "emailInvoice") === "yes";
  const back = `/admin/box-office${mobile ? "/pos" : ""}?session=${encodeURIComponent(sessionId)}`;
  const { supabase, userId } = await requireStaff(back, "box_office");
  const buyerName = text(formData, "buyerName");
  const buyerEmail = text(formData, "buyerEmail");
  const origin = (await headers()).get("origin");
  if (mobile && (!buyerName || buyerName.length > 200 || !buyerEmail || buyerEmail.length > 320 ||
    text(formData, "accountConsent") !== "yes" || !origin)) {
    redirect(errorUrl(back, "Enter the customer’s name and email and confirm their account consent."));
  }
  const paymentMethod = text(formData, "paymentMethod");
  const items = formData
    .getAll("ticketTypeId")
    .map(String)
    .map((ticketTypeId) => ({
      ticket_type_id: ticketTypeId,
      quantity: Number(text(formData, `quantity-${ticketTypeId}`) || 0),
    }))
    .filter((item) => item.quantity !== 0);
  if (!items.length) redirect(errorUrl(back, "Choose at least one ticket."));
  if (items.some((item) => !Number.isInteger(item.quantity)))
    redirect(errorUrl(back, "Ticket quantities must be whole numbers."));
  if (mobile) {
    const dates = await getUpcomingEventDates(supabase, { includeUnticketed: true }).catch((error: unknown) => {
      console.error("Could not validate the Mobile POS event date", error);
      redirect(errorUrl(back, "Event dates couldn’t be loaded. Try again."));
    });
    if (!dates.some((date) => date.sessionId === sessionId)) {
      redirect(errorUrl(back, "Choose an upcoming event date."));
    }
  }

  const { data: orderId, error } = await supabase.rpc(
    "create_box_office_order",
    {
      p_session_id: sessionId,
      p_items: items,
      p_payment_method: paymentMethod,
      p_buyer_name: buyerName,
      p_buyer_email: buyerEmail,
      p_note: text(formData, "note"),
    },
  );
  if (error || !orderId)
    redirect(errorUrl(back, error?.message ?? "Unable to record the sale."));

  if (paymentMethod !== "stripe") {
    if (mobile && origin) {
      const { account, invoice } = await fulfillPosSale(orderId, origin, emailInvoice, userId);
      const status = [
        "Sale recorded and tickets issued.",
        invoice === "sent" ? "Invoice and tickets emailed." : "",
        emailInvoice && invoice !== "sent" ? "The invoice email could not be sent. Open the ticket order to resend the tickets." : "",
        !account ? "Automatic account setup could not be completed." : "",
      ].filter(Boolean).join(" ");
      revalidatePath("/admin/box-office");
      revalidatePath("/admin/box-office/pos");
      revalidatePath("/admin/ticket-orders");
      redirect(`${back}&order=${orderId}&message=${encodeURIComponent(status)}`);
    }
    await sendTicketCodesEmail(
      orderId,
      "Thank you for buying tickets at the Allens Lane box office. Your tickets are below.",
    );
    revalidatePath("/admin/box-office");
    revalidatePath("/admin/ticket-orders");
    redirect(
      `/admin/ticket-orders/${orderId}?message=${encodeURIComponent("Sale recorded and tickets issued.")}`,
    );
  }

  // Card through Stripe: the customer enters their card on Stripe's page on
  // this device. Tickets are issued when the Stripe webhook confirms payment.
  const admin = createAdminClient(userId);
  const { data: order } = await admin
    .from("ticket_orders")
    .select("id,total_cents,buyer_email,catalog_sessions(catalog_items(title))")
    .eq("id", orderId)
    .maybeSingle();
  const { data: tickets } = await admin
    .from("tickets")
    .select("ticket_type_id,ticket_types(name,price_cents)")
    .eq("ticket_order_id", orderId);
  const lines = new Map<string, { name: string; price: number; quantity: number }>();
  for (const ticket of (tickets ?? []) as unknown as {
    ticket_type_id: string;
    ticket_types: { name?: string; price_cents?: number } | null;
  }[]) {
    const line = lines.get(ticket.ticket_type_id) ?? {
      name: ticket.ticket_types?.name ?? "Admission",
      price: ticket.ticket_types?.price_cents ?? 0,
      quantity: 0,
    };
    line.quantity += 1;
    lines.set(ticket.ticket_type_id, line);
  }
  const title =
    (order?.catalog_sessions as unknown as {
      catalog_items?: { title?: string } | null;
    } | null)?.catalog_items?.title ?? "Allens Lane event";
  let checkoutUrl: string | null = null;
  let checkoutError: string | null = null;
  try {
    if (!origin || !order) throw new Error("Unable to start card checkout.");
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      customer_email: order.buyer_email ?? undefined,
      metadata: {
        ticket_order_id: order.id,
        order_type: "ticket",
        ...(mobile ? { mobile_pos: "yes", email_invoice: emailInvoice ? "yes" : "no" } : {}),
      },
      line_items: [...lines.values()]
        .filter((line) => line.price > 0)
        .map((line) => ({
          quantity: line.quantity,
          price_data: {
            currency: "usd",
            unit_amount: line.price,
            product_data: { name: `${title}: ${line.name}` },
          },
        })),
      success_url: `${origin}${mobile ? `${back}&order=${order.id}&` : `/admin/ticket-orders/${order.id}?`}message=${encodeURIComponent("Card checkout complete. Tickets are issued once Stripe confirms payment.")}`,
      cancel_url: `${origin}/admin/ticket-orders/${order.id}?error=${encodeURIComponent("Card payment was cancelled. No tickets were issued.")}`,
    });
    checkoutUrl = session.url;
  } catch (stripeError) {
    checkoutError =
      stripeError instanceof Error
        ? stripeError.message
        : "Unable to start card checkout.";
  }
  if (!checkoutUrl) {
    await admin
      .from("ticket_orders")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", orderId)
      .eq("status", "pending_payment");
    redirect(errorUrl(back, checkoutError ?? "Unable to start card checkout."));
  }
  redirect(checkoutUrl);
}

export async function resendCustomerTicket(formData: FormData) {
  const orderId = text(formData, "orderId");
  const ticketId = text(formData, "ticketId");
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (!uuid.test(orderId) || !uuid.test(ticketId)) redirect("/admin/ticket-orders");
  const back = `/admin/ticket-orders/${orderId}`;
  const { supabase } = await requireStaffPermission(["orders", "box_office"], back);
  const { data: ticket } = await supabase.from("tickets").select("id")
    .eq("id", ticketId).eq("ticket_order_id", orderId).eq("status", "issued").maybeSingle();
  if (!ticket) redirect(errorUrl(back, "This ticket is no longer available to email."));

  const result = await sendTicketCodesEmail(
    orderId,
    "Here is a replacement copy of your Allens Lane ticket. Your original ticket code still works.",
    ticketId,
  ).catch(() => "failed");

  if (result === "sent") redirect(`${back}?message=Ticket+sent+to+the+customer+email+on+file.`);
  if (result === "missing_email") redirect(errorUrl(back, "This order has no customer email on file."));
  if (result === "unavailable") redirect(errorUrl(back, "This ticket is no longer available to email."));
  redirect(errorUrl(back, "The ticket email could not be sent. Please try again."));
}

export async function cancelPendingBoxOfficeOrder(formData: FormData) {
  const orderId = text(formData, "orderId");
  const back = `/admin/ticket-orders/${orderId}`;
  const { userId } = await requireStaff(back, "box_office");
  const { data, error } = await createAdminClient(userId)
    .from("ticket_orders")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", orderId)
    .eq("sales_channel", "box_office")
    .eq("status", "pending_payment")
    .select("id")
    .maybeSingle();
  if (error || !data)
    redirect(errorUrl(back, error?.message ?? "That sale is no longer waiting for payment."));
  revalidatePath("/admin/box-office");
  redirect(`${back}?message=Unpaid+sale+cancelled.`);
}

export async function voidBoxOfficeOrder(formData: FormData) {
  const orderId = text(formData, "orderId");
  const back = `/admin/ticket-orders/${orderId}`;
  const { supabase } = await requireStaff(back, "box_office");
  const { data, error } = await supabase.rpc("void_box_office_order", {
    p_order_id: orderId,
    p_note: text(formData, "note"),
  });
  const reasons: Record<string, string> = {
    not_voidable:
      "Only paid cash, check, other-card or complimentary box office sales can be voided. Refund Stripe card sales from Ticket orders.",
    checked_in: "Tickets on this sale have already been checked in.",
    exchanged: "Some tickets on this sale were exchanged, so it cannot be voided.",
  };
  if (error || data !== "voided")
    redirect(errorUrl(back, error?.message ?? reasons[String(data)] ?? "Unable to void the sale."));
  revalidatePath("/admin/box-office");
  revalidatePath("/admin/ticket-orders");
  redirect(
    `${back}?message=${encodeURIComponent("Sale voided and seats released. Return the payment to the customer.")}`,
  );
}

export async function exchangeTickets(formData: FormData) {
  const orderId = text(formData, "orderId");
  const back = `/admin/ticket-orders/${orderId}`;
  const { supabase, userId } = await requireStaff(back, "ticket_exchanges");
  const ticketIds = formData.getAll("ticketId").map(String).filter(Boolean);
  const newTicketTypeId = text(formData, "newTicketTypeId");
  if (!ticketIds.length)
    redirect(errorUrl(back, "Choose the tickets to exchange."));
  if (!newTicketTypeId)
    redirect(errorUrl(back, "Choose the new date or ticket type."));

  const { data, error } = await supabase.rpc("exchange_tickets", {
    p_ticket_ids: ticketIds,
    p_new_ticket_type_id: newTicketTypeId,
    p_settlement: text(formData, "settlement") || "none",
    p_note: text(formData, "note"),
  });
  if (error || !data)
    redirect(errorUrl(back, error?.message ?? "Unable to exchange the tickets."));
  const result = data as {
    exchange_id: string;
    order_id: string;
    difference_cents: number;
    settlement: string;
  };

  let refundProblem: string | null = null;
  if (result.settlement === "stripe_refund" && result.difference_cents < 0) {
    const admin = createAdminClient(userId);
    const { data: original } = await admin
      .from("ticket_orders")
      .select("stripe_payment_intent_id")
      .eq("id", orderId)
      .maybeSingle();
    try {
      if (!original?.stripe_payment_intent_id)
        throw new Error("The original Stripe payment was not found.");
      const refund = await getStripe().refunds.create(
        {
          payment_intent: original.stripe_payment_intent_id,
          amount: -result.difference_cents,
          metadata: {
            allens_lane_ticket_exchange_id: result.exchange_id,
          },
        },
        { idempotencyKey: `allens-lane-ticket-exchange-${result.exchange_id}` },
      );
      await admin
        .from("ticket_exchanges")
        .update({ stripe_refund_id: refund.id })
        .eq("id", result.exchange_id);
    } catch (stripeError) {
      refundProblem =
        stripeError instanceof Error
          ? stripeError.message
          : "Stripe could not create the refund.";
    }
  }

  await sendTicketCodesEmail(
    result.order_id,
    "Your Allens Lane tickets were exchanged. Your new tickets are below, and your old ticket codes no longer work.",
  );
  revalidatePath("/admin/ticket-orders");
  revalidatePath("/admin/check-in");
  revalidatePath("/account");
  const newOrderPath = `/admin/ticket-orders/${result.order_id}`;
  if (refundProblem)
    redirect(
      errorUrl(
        newOrderPath,
        `The exchange is done, but the refund of the difference failed (${refundProblem}). Refund it from the Stripe dashboard.`,
      ),
    );
  redirect(
    `${newOrderPath}?message=${encodeURIComponent("Tickets exchanged. The new tickets are below.")}`,
  );
}

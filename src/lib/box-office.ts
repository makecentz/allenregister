import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeEmailHtml, sendTransactionalEmail } from "@/lib/email";
import { formatEventWhen } from "@/lib/event-times";
import { sessionEndsAt } from "@/lib/events";
import { createAdminClient } from "@/lib/supabase/admin";

export const BOX_OFFICE_PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "check", label: "Check" },
  { value: "card_other", label: "Card on another reader" },
  { value: "stripe", label: "Card through Stripe (opens checkout)" },
  { value: "comp", label: "Complimentary (no charge)" },
] as const;

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  stripe: "Stripe card",
  cash: "Cash",
  check: "Check",
  card_other: "Card (other reader)",
  comp: "Complimentary",
  waived: "Waived",
  none: "No charge",
};

export const SALES_CHANNEL_LABELS: Record<string, string> = {
  online: "Online",
  box_office: "Box office",
  exchange: "Exchange",
};

export const EXCHANGE_SETTLEMENTS = {
  more: [
    { value: "cash", label: "Customer paid the difference in cash" },
    { value: "check", label: "Customer paid the difference by check" },
    { value: "card_other", label: "Customer paid on another card reader" },
    { value: "waived", label: "Waive the difference" },
  ],
  less: [
    { value: "none", label: "Keep the difference (no refund)" },
    { value: "stripe_refund", label: "Refund the difference to the original card" },
  ],
} as const;

export const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export const eventDateTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/New_York",
});

type TicketEmailRow = {
  ticket_code: string;
  ticket_types: {
    name?: string;
    catalog_sessions?: {
      starts_at?: string;
      doors_open_at?: string | null;
      ends_at?: string | null;
      location?: string | null;
      catalog_items?: { title?: string } | null;
    } | null;
  } | null;
};

/**
 * Emails the ticket codes on an order to its buyer. Used for box office sales
 * and exchanges, where the buyer may not have an Allens Lane account.
 */
export async function sendTicketCodesEmail(orderId: string, intro: string, ticketId?: string, includeInvoice = false) {
  const admin = createAdminClient();
  const { data: order } = await admin
    .from("ticket_orders")
    .select("id,buyer_email,buyer_name,account_id,status,staff_note,total_cents,payment_method")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || ((ticketId || includeInvoice) && (order.status !== "paid" || /^demo\b/i.test(order.staff_note ?? "")))) {
    return "unavailable";
  }
  let to: string | null = order.buyer_email;
  if (!to && order.account_id) {
    const { data } = await admin.auth.admin.getUserById(order.account_id);
    to = data.user?.email ?? null;
  }
  if (!to) return "missing_email";
  const query = admin
    .from("tickets")
    .select(
      "ticket_code,ticket_types(name,catalog_sessions(starts_at,doors_open_at,ends_at,location,catalog_items(title)))",
    )
    .eq("ticket_order_id", orderId)
    .eq("status", "issued");
  const { data: tickets, error } = await (ticketId ? query.eq("id", ticketId) : query);
  if (error) return "unavailable";
  const rows = (tickets ?? []) as unknown as TicketEmailRow[];
  if (!rows.length) return "unavailable";
  const first = rows[0].ticket_types?.catalog_sessions;
  const title = first?.catalog_items?.title ?? "Allens Lane event";
  const when = formatEventWhen(first ?? {}, "full");
  const where = first?.location ?? "Allens Lane Art Center";
  const lines = rows.map(
    (row) => `${row.ticket_types?.name ?? "Admission"}: ${row.ticket_code}`,
  );
  const footer =
    "Show these ticket codes at the door. Each code admits one person.";
  const invoice = includeInvoice ? [
    "Paid invoice · Allens Lane Art Center",
    `Order ${order.id}`,
    ...(order.buyer_name ? [`Customer: ${order.buyer_name}`] : []),
    `Tickets: ${rows.length}`,
    `Amount paid: ${money.format(order.total_cents / 100)}`,
    `Payment: ${PAYMENT_METHOD_LABELS[order.payment_method] ?? "Box office"}`,
  ] : [];
  const result = await sendTransactionalEmail({
    to,
    subject: includeInvoice ? `Your paid invoice and tickets for ${title}` : `Your ${ticketId ? "ticket" : "tickets"} for ${title}`,
    html: `<p>${escapeEmailHtml(intro)}</p><p><strong>${escapeEmailHtml(title)}</strong><br>${escapeEmailHtml(when)}<br>${escapeEmailHtml(where)}</p>${invoice.length ? `<p>${invoice.map(escapeEmailHtml).join("<br>")}</p>` : ""}<ul>${lines.map((line) => `<li>${escapeEmailHtml(line)}</li>`).join("")}</ul><p>${escapeEmailHtml(footer)}</p>`,
    text: [intro, [title, when, where].join("\n"), invoice.join("\n"), lines.join("\n"), footer].filter(Boolean).join("\n\n"),
  });
  return result.delivered ? "sent" : "failed";
}

export type EventDateOption = {
  eventId: string;
  sessionId: string;
  title: string;
  startsAt: string;
  doorsOpenAt: string | null;
  location: string | null;
  status: string;
  ticketTypes: {
    id: string;
    name: string;
    price_cents: number;
    capacity: number | null;
  }[];
};

/**
 * Upcoming event dates (from yesterday on) with the ticket types on sale,
 * for the box office and exchange screens. Uses the staff member's client.
 */
export async function getUpcomingEventDates(
  supabase: SupabaseClient,
  { includeUnticketed = false }: { includeUnticketed?: boolean } = {},
): Promise<EventDateOption[]> {
  const now = Date.now();
  const since = new Date(now - 86400000).toISOString();
  const query = supabase
    .from("catalog_sessions")
    .select(
      "id,catalog_item_id,starts_at,ends_at,doors_open_at,location,catalog_items!inner(title,status,item_type,location)",
    )
    .eq("catalog_items.item_type", "event")
    .neq("catalog_items.status", "archived");
  const { data: sessions, error: sessionError } = await (includeUnticketed
    ? query.or(`starts_at.gte.${since},ends_at.gte.${new Date(now).toISOString()}`)
    : query.gte("starts_at", since))
    .order("starts_at")
    .limit(200);
  if (sessionError) throw sessionError;
  const sessionRows = (sessions ?? []) as unknown as {
    id: string;
    catalog_item_id: string;
    starts_at: string;
    ends_at: string | null;
    doors_open_at: string | null;
    location: string | null;
    catalog_items: { title: string; status: string; location: string | null };
  }[];
  const eligible = includeUnticketed ? sessionRows.filter((session) => sessionEndsAt(session) >= now) : sessionRows;
  if (!eligible.length) return [];
  const { data: types, error: tierError } = await supabase
    .from("ticket_types")
    .select("id,event_session_id,name,price_cents,capacity")
    .in(
      "event_session_id",
      eligible.map((session) => session.id),
    )
    .eq("is_active", true)
    .order("sort_order");
  if (tierError) throw tierError;
  return eligible
    .map((session) => ({
      eventId: session.catalog_item_id,
      sessionId: session.id,
      title: session.catalog_items.title,
      startsAt: session.starts_at,
      doorsOpenAt: session.doors_open_at,
      location: session.location ?? session.catalog_items.location,
      status: session.catalog_items.status,
      ticketTypes: (types ?? [])
        .filter((type) => type.event_session_id === session.id)
        .map(({ id, name, price_cents, capacity }) => ({
          id,
          name,
          price_cents,
          capacity,
        })),
    }))
    .filter((session) => includeUnticketed || session.ticketTypes.length);
}

import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import {
  cancelPendingBoxOfficeOrder,
  exchangeTickets,
  resendCustomerTicket,
  voidBoxOfficeOrder,
} from "@/app/admin/box-office-actions";
import { refundTicketOrder } from "@/app/admin/order-actions";
import { PrintButton } from "@/components/print-button";
import { SendTicketButton } from "@/components/send-ticket-button";
import {
  EXCHANGE_SETTLEMENTS,
  PAYMENT_METHOD_LABELS,
  SALES_CHANNEL_LABELS,
  eventDateTime,
  getUpcomingEventDates,
  money,
} from "@/lib/box-office";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/staff-access";
import { formatEventWhen } from "@/lib/event-times";

export const instant = false;

type OrderDetail = {
  id: string;
  account_id: string | null;
  status: string;
  total_cents: number;
  sales_channel: string;
  payment_method: string | null;
  buyer_name: string | null;
  buyer_email: string | null;
  sold_by: string | null;
  staff_note: string | null;
  exchanged_from_order_id: string | null;
  stripe_payment_intent_id: string | null;
  created_at: string;
  catalog_sessions: {
    starts_at?: string;
    doors_open_at?: string | null;
    ends_at?: string | null;
    location?: string | null;
    catalog_items?: { title?: string; location?: string | null } | null;
  } | null;
};

type TicketDetail = {
  id: string;
  ticket_code: string;
  status: string;
  checked_in_at: string | null;
  ticket_types: { name?: string; price_cents?: number } | null;
};

type ExchangeRow = {
  id: string;
  from_order_id: string;
  to_order_id: string;
  ticket_count: number;
  price_difference_cents: number;
  settlement: string;
  stripe_refund_id: string | null;
  created_at: string;
};

const SETTLEMENT_SUMMARY: Record<string, string> = {
  none: "no money changed hands",
  cash: "difference paid in cash",
  check: "difference paid by check",
  card_other: "difference paid on another card reader",
  waived: "difference waived",
  stripe_refund: "difference refunded to the original card",
};

export default async function TicketOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { orderId } = await params;
  const { message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect(`/login?next=/admin/ticket-orders/${orderId}`);
  const access = await requirePagePermission(supabase, claims.claims.sub, [
    "orders",
    "box_office",
    "ticket_exchanges",
    "refunds",
  ]);

  const { data: orderData } = await supabase
    .from("ticket_orders")
    .select(
      "id,account_id,status,total_cents,sales_channel,payment_method,buyer_name,buyer_email,sold_by,staff_note,exchanged_from_order_id,stripe_payment_intent_id,created_at,catalog_sessions(starts_at,doors_open_at,ends_at,location,catalog_items(title,location))",
    )
    .eq("id", orderId)
    .maybeSingle();
  if (!orderData) notFound();
  const order = orderData as unknown as OrderDetail;
  const canEmailTickets = order.status === "paid" && can(access, ["orders", "box_office"]);
  const emailUnavailable = /^demo\b/i.test(order.staff_note ?? "")
    ? "Email sending is off for demo orders."
    : !order.buyer_email && !order.account_id
      ? "No customer email on file."
      : null;

  const [{ data: ticketData }, { data: exchangeData }] = await Promise.all([
    supabase
      .from("tickets")
      .select("id,ticket_code,status,checked_in_at,ticket_types(name,price_cents)")
      .eq("ticket_order_id", order.id)
      .order("created_at"),
    supabase
      .from("ticket_exchanges")
      .select(
        "id,from_order_id,to_order_id,ticket_count,price_difference_cents,settlement,stripe_refund_id,created_at",
      )
      .or(`from_order_id.eq.${order.id},to_order_id.eq.${order.id}`)
      .order("created_at"),
  ]);
  const tickets = (ticketData ?? []) as unknown as TicketDetail[];
  const exchanges = (exchangeData ?? []) as ExchangeRow[];
  const profileIds = [order.account_id, order.sold_by].filter(
    (id): id is string => Boolean(id),
  );
  const { data: profiles } = profileIds.length
    ? await supabase.from("profiles").select("id,full_name").in("id", profileIds)
    : { data: [] };
  const nameFor = (id: string | null) =>
    profiles?.find((profile) => profile.id === id)?.full_name ?? null;

  const issued = tickets.filter((ticket) => ticket.status === "issued");
  const checkedIn = tickets.some((ticket) => ticket.status === "checked_in");
  const exchanged = tickets.some((ticket) => ticket.status === "exchanged");
  const canExchange =
    can(access, "ticket_exchanges") && order.status === "paid" && issued.length > 0;
  const canVoid =
    can(access, "box_office") &&
    order.sales_channel === "box_office" &&
    order.status === "paid" &&
    order.payment_method !== "stripe" &&
    !checkedIn &&
    !exchanged;
  const canRefund =
    can(access, "refunds") &&
    order.status === "paid" &&
    Boolean(order.stripe_payment_intent_id) &&
    !checkedIn &&
    !exchanged;
  const canCancelPending =
    can(access, "box_office") &&
    order.sales_channel === "box_office" && order.status === "pending_payment";
  const dates = canExchange ? await getUpcomingEventDates(supabase) : [];
  const qrCodes = new Map(
    await Promise.all(
      issued.map(
        async (ticket) =>
          [
            ticket.id,
            await QRCode.toDataURL(ticket.ticket_code, {
              errorCorrectionLevel: "M",
              margin: 1,
              width: 240,
            }),
          ] as const,
      ),
    ),
  );
  const title = order.catalog_sessions?.catalog_items?.title ?? "Allens Lane event";
  const when = formatEventWhen(order.catalog_sessions ?? {});
  const where =
    order.catalog_sessions?.location ??
    order.catalog_sessions?.catalog_items?.location ??
    "Allens Lane Art Center";

  return (
    <main className="admin-page">
      <header className="admin-header no-print">
        <div>
          <p className="eyebrow">Ticket order</p>
          <h1>{title}</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin/ticket-orders">
            Ticket orders
          </Link>
          <Link className="admin-home" href="/admin/box-office">
            Box office
          </Link>
          {issued.length ? <PrintButton /> : null}
        </div>
      </header>
      {message ? <p className="success-message no-print">{message}</p> : null}
      {error ? <p className="form-error no-print">{error}</p> : null}

      <section className="admin-review no-print">
        <dl>
          <dt>Event date</dt>
          <dd>
            {when} · {where}
          </dd>
          <dt>Status</dt>
          <dd>{order.status.replace("_", " ")}</dd>
          <dt>Sold</dt>
          <dd>
            {SALES_CHANNEL_LABELS[order.sales_channel] ?? order.sales_channel}
            {" · "}
            {eventDateTime.format(new Date(order.created_at))}
            {nameFor(order.sold_by) ? ` · by ${nameFor(order.sold_by)}` : ""}
          </dd>
          <dt>Buyer</dt>
          <dd>
            {order.buyer_name ?? nameFor(order.account_id) ?? "Walk-up"}
            {order.buyer_email ? ` · ${order.buyer_email}` : ""}
            {order.account_id ? " · has an Allens Lane account" : ""}
          </dd>
          <dt>Paid</dt>
          <dd>
            {money.format(order.total_cents / 100)}
            {order.payment_method
              ? ` · ${PAYMENT_METHOD_LABELS[order.payment_method] ?? order.payment_method}`
              : order.stripe_payment_intent_id
                ? " · Stripe card"
                : ""}
          </dd>
          {order.staff_note ? (
            <>
              <dt>Staff note</dt>
              <dd>{order.staff_note}</dd>
            </>
          ) : null}
          {order.exchanged_from_order_id ? (
            <>
              <dt>Exchanged from</dt>
              <dd>
                <Link href={`/admin/ticket-orders/${order.exchanged_from_order_id}`}>
                  Original order
                </Link>
              </dd>
            </>
          ) : null}
        </dl>
        {exchanges.filter((row) => row.from_order_id === order.id).map((row) => (
          <p className="small-note" key={row.id}>
            {row.ticket_count} ticket{row.ticket_count === 1 ? "" : "s"} exchanged
            on {eventDateTime.format(new Date(row.created_at))}
            {row.price_difference_cents
              ? ` (${row.price_difference_cents > 0 ? "+" : "−"}${money.format(Math.abs(row.price_difference_cents) / 100)}, ${SETTLEMENT_SUMMARY[row.settlement]}${row.settlement === "stripe_refund" && !row.stripe_refund_id ? ", refund not confirmed" : ""})`
              : ""}
            .{" "}
            <Link href={`/admin/ticket-orders/${row.to_order_id}`}>
              View new tickets
            </Link>
          </p>
        ))}
        <div className="box-office-actions">
          {canCancelPending ? (
            <form action={cancelPendingBoxOfficeOrder}>
              <input name="orderId" type="hidden" value={order.id} />
              <button className="button">Cancel unpaid sale</button>
            </form>
          ) : null}
          {canVoid ? (
            <form action={voidBoxOfficeOrder}>
              <input name="orderId" type="hidden" value={order.id} />
              <input
                aria-label="Reason for voiding"
                maxLength={1000}
                name="note"
                placeholder="Reason (optional)"
              />
              <button className="button order-refund">Void sale and release seats</button>
            </form>
          ) : null}
          {canRefund ? (
            <form action={refundTicketOrder}>
              <input name="orderId" type="hidden" value={order.id} />
              <button className="button order-refund">Refund order through Stripe</button>
            </form>
          ) : null}
        </div>
      </section>

      <section className="ticket-print-sheet">
        <h2 className="no-print">Tickets</h2>
        <div className="ticket-print-grid">
          {tickets.map((ticket) => (
            <article
              className={`ticket-print${ticket.status === "issued" ? "" : " no-print"}`}
              key={ticket.id}
            >
              <p className="eyebrow">Allens Lane event ticket</p>
              <h3>{title}</h3>
              <p>
                {ticket.ticket_types?.name ?? "Admission"} · {when}
              </p>
              {qrCodes.get(ticket.id) ? (
                <Image
                  alt={`QR code for ticket ${ticket.ticket_code}`}
                  height={120}
                  src={qrCodes.get(ticket.id) as string}
                  unoptimized
                  width={120}
                />
              ) : null}
              <p className="ticket-pass-code">{ticket.ticket_code}</p>
              <p className="small-note">
                <i
                  className={`status-dot ${ticket.status === "issued" ? "published" : "draft"}`}
                />
                {ticket.status.replace("_", " ")}
              </p>
              {ticket.status === "issued" && canEmailTickets && (emailUnavailable ? (
                <div className="no-print">
                  <button className="button" type="button" disabled>Send to customer email</button>
                  <p className="small-note">{emailUnavailable}</p>
                </div>
              ) : (
                  <form action={resendCustomerTicket} className="no-print">
                    <input name="orderId" type="hidden" value={order.id} />
                    <input name="ticketId" type="hidden" value={ticket.id} />
                    <SendTicketButton />
                  </form>
              ))}
            </article>
          ))}
        </div>
        {!tickets.length ? <p className="admin-empty">No tickets on this order.</p> : null}
      </section>

      {canExchange ? (
        <form action={exchangeTickets} className="admin-form no-print">
          <input name="orderId" type="hidden" value={order.id} />
          <h2>Exchange tickets</h2>
          <p className="small-note">
            Move tickets to another date, event or ticket type. The old codes
            stop working, their seats are released, and new tickets are issued
            and emailed to the buyer.
          </p>
          <fieldset className="box-office-payment">
            <legend>Tickets to exchange</legend>
            {issued.map((ticket) => (
              <label key={ticket.id}>
                <input defaultChecked name="ticketId" type="checkbox" value={ticket.id} />
                {ticket.ticket_types?.name ?? "Admission"} ·{" "}
                {money.format((ticket.ticket_types?.price_cents ?? 0) / 100)} ·{" "}
                {ticket.ticket_code}
              </label>
            ))}
          </fieldset>
          <label>
            New date and ticket type
            <select defaultValue="" name="newTicketTypeId" required>
              <option disabled value="">
                Choose where the tickets should go
              </option>
              {dates.map((date) => (
                <optgroup
                  key={date.sessionId}
                  label={`${date.title} · ${formatEventWhen({ starts_at: date.startsAt, doors_open_at: date.doorsOpenAt })}`}
                >
                  {date.ticketTypes.map((type) => (
                    <option
                      disabled={type.capacity === 0}
                      key={type.id}
                      value={type.id}
                    >
                      {type.name} · {money.format(type.price_cents / 100)}
                      {type.capacity === null ? "" : ` · ${type.capacity} left`}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label>
            Price difference
            <select defaultValue="none" name="settlement">
              <option value="none">No difference, or keep it (no refund)</option>
              <optgroup label="If the new tickets cost more">
                {EXCHANGE_SETTLEMENTS.more.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
              {order.stripe_payment_intent_id ? (
                <optgroup label="If the new tickets cost less">
                  <option value="stripe_refund">
                    Refund the difference to the original card
                  </option>
                </optgroup>
              ) : null}
            </select>
          </label>
          <label>
            Note
            <textarea maxLength={1000} name="note" placeholder="Optional" rows={2} />
          </label>
          <button className="button button-primary">Exchange tickets</button>
        </form>
      ) : null}
    </main>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { refundTicketOrder } from "@/app/admin/order-actions";
import { SALES_CHANNEL_LABELS } from "@/lib/box-office";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/staff-access";

export const instant = false;

type TicketRow = { ticket_order_id: string; status: string };
type OrderRow = {
  id: string;
  status: string;
  sales_channel: string;
  buyer_name: string | null;
  stripe_payment_intent_id: string | null;
  total_cents: number;
  created_at: string;
  catalog_sessions: {
    starts_at?: string;
    catalog_items?: { title?: string } | null;
  } | null;
};

export default async function TicketOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const user = claims?.claims;
  if (!user) redirect("/login?next=/admin/ticket-orders");
  const access = await requirePagePermission(supabase, user.sub, "orders");

  const { data: orders } = await supabase
    .from("ticket_orders")
    .select(
      "id,status,total_cents,created_at,sales_channel,buyer_name,stripe_payment_intent_id,catalog_sessions(starts_at,catalog_items(title))",
    )
    .order("created_at", { ascending: false })
    .limit(100);
  const orderRows = (orders ?? []) as unknown as OrderRow[];
  const orderIds = orderRows.map((order) => order.id);
  const { data: tickets } = orderIds.length
    ? await supabase
        .from("tickets")
        .select("ticket_order_id,status")
        .in("ticket_order_id", orderIds)
    : { data: [] };
  const ticketsByOrder = new Map<string, TicketRow[]>();
  for (const ticket of (tickets ?? []) as TicketRow[])
    ticketsByOrder.set(ticket.ticket_order_id, [
      ...(ticketsByOrder.get(ticket.ticket_order_id) ?? []),
      ticket,
    ]);

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>Ticket orders</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin/events">
            Events
          </Link>
          <Link className="admin-home" href="/admin/box-office">
            Box office
          </Link>
          <Link className="button button-primary" href="/admin/check-in">
            Open check-in
          </Link>
        </div>
      </header>
      <p className="admin-page-intro">
        Review ticket sales, attendance, and full-order refunds. Open an order
        to print its tickets or exchange them for another date. Tickets that
        have been checked in cannot be refunded from the portal.
      </p>
      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
      <section className="admin-table ticket-order-table">
        <div className="admin-table-head">
          <span>Event</span>
          <span>Purchased</span>
          <span>Tickets</span>
          <span>Check-in</span>
          <span>Total</span>
          <span>Status</span>
        </div>
        {orderRows.length ? (
          orderRows.map((order) => {
            const orderTickets = ticketsByOrder.get(order.id) ?? [];
            const checkedIn = orderTickets.filter(
              (ticket) => ticket.status === "checked_in",
            ).length;
            const exchanged = orderTickets.some(
              (ticket) => ticket.status === "exchanged",
            );
            return (
              <div className="admin-table-row" key={order.id}>
                <strong>
                  <Link href={`/admin/ticket-orders/${order.id}`}>
                    {order.catalog_sessions?.catalog_items?.title ??
                      "Allens Lane event"}
                  </Link>
                  {order.sales_channel !== "online" || order.buyer_name ? (
                    <small className="admin-row-note">
                      {SALES_CHANNEL_LABELS[order.sales_channel]}
                      {order.buyer_name ? ` · ${order.buyer_name}` : ""}
                    </small>
                  ) : null}
                </strong>
                <span>
                  {new Intl.DateTimeFormat("en-US", {
                    dateStyle: "medium",
                  }).format(new Date(order.created_at))}
                </span>
                <span>{orderTickets.length}</span>
                <span>
                  {checkedIn} / {orderTickets.length}
                </span>
                <span>${(order.total_cents / 100).toFixed(2)}</span>
                <span className="order-operation">
                  <span>
                    <i
                      className={`status-dot ${order.status === "paid" ? "published" : "draft"}`}
                    />
                    {order.status.replace("_", " ")}
                  </span>
                  {can(access, "refunds") &&
                  order.status === "paid" &&
                  checkedIn === 0 &&
                  !exchanged &&
                  order.stripe_payment_intent_id ? (
                    <form action={refundTicketOrder}>
                      <input name="orderId" type="hidden" value={order.id} />
                      <button className="button order-refund">
                        Refund order
                      </button>
                    </form>
                  ) : null}
                </span>
              </div>
            );
          })
        ) : (
          <p className="admin-empty">
            Ticket orders will appear here when customers complete checkout.
          </p>
        )}
      </section>
    </main>
  );
}

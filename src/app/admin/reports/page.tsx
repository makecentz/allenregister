import Link from "next/link";
import { redirect } from "next/navigation";
import { ReportPrintControls, ReportPrintHeader } from "@/components/report-print";
import { loadRevenueReport } from "@/lib/revenue-report";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/staff-access";

export const instant = false;

type RosterRow = {
  id: string;
  status: string;
  price_cents: number;
  created_at: string;
  catalog_items: { title?: string; item_type?: string } | null;
  participants: {
    first_name?: string;
    last_name?: string;
    birth_date?: string | null;
  } | null;
};

type CommerceOrder = {
  id: string;
  status: string;
  subtotal_cents: number;
  created_at: string;
  order_items:
    { title?: string; item_type?: string; quantity?: number }[] | null;
};
type DonationRevenue = { status: string; amount_cents: number };

const reportOptions = [
  ["overview", "Operations overview"],
  ["registrations", "Registration roster"],
  ["orders", "Commerce orders"],
  ["revenue", "Revenue"],
  ["tickets", "Ticket activity"],
] as const;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ report?: string | string[] }>;
}) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login?next=/admin/reports");
  const access = await requirePagePermission(supabase, user.sub, "reports");
  const { report } = await searchParams;
  const [selected, title] = reportOptions.find(([value]) => value === report) ?? reportOptions[0];

  const [
    { count: catalogCount },
    { count: publishedCount },
    { data: registrations },
    { data: tickets },
    { data: commerceOrders },
    { data: donationRows },
    revenue,
  ] = await Promise.all([
    supabase.from("catalog_items").select("id", { count: "exact", head: true }),
    supabase
      .from("catalog_items")
      .select("id", { count: "exact", head: true })
      .eq("status", "published"),
    supabase
      .from("registrations")
      .select(
        "id,status,price_cents,created_at,catalog_items(title,item_type),participants(first_name,last_name,birth_date)",
      )
      .order("created_at", { ascending: false }),
    supabase
      .from("tickets")
      .select(
        "id,status,ticket_code,created_at,ticket_types(name,catalog_sessions(catalog_items(title)))",
      )
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("orders")
      .select(
        "id,status,subtotal_cents,created_at,order_items(title,item_type,quantity)",
      )
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("donations").select("status,amount_cents").limit(1000),
    selected === "revenue" ? loadRevenueReport(supabase) : [],
  ]);
  const rows = (registrations ?? []) as unknown as RosterRow[];
  const drafts = rows.filter(
    (registration) => registration.status === "draft",
  ).length;
  const confirmed = rows.filter(
    (registration) => registration.status === "confirmed",
  ).length;
  const ticketRows = (tickets ?? []) as unknown as {
    id: string;
    status: string;
    ticket_code: string;
    created_at: string;
    ticket_types: {
      name?: string;
      catalog_sessions?: { catalog_items?: { title?: string } | null } | null;
    } | null;
  }[];
  const issuedTickets = ticketRows.filter(
    (ticket) => ticket.status === "issued" || ticket.status === "checked_in",
  ).length;
  const checkedInTickets = ticketRows.filter(
    (ticket) => ticket.status === "checked_in",
  ).length;
  const orderRows = (commerceOrders ?? []) as unknown as CommerceOrder[];
  const paidCommerceOrders = orderRows.filter(
    (order) => order.status === "paid",
  );
  const commerceRevenue = paidCommerceOrders.reduce(
    (sum, order) => sum + order.subtotal_cents,
    0,
  );
  const registrationRevenue = rows
    .filter((registration) => registration.status === "confirmed")
    .reduce((sum, registration) => sum + registration.price_cents, 0);
  const donationRevenue = ((donationRows ?? []) as DonationRevenue[])
    .filter((donation) => donation.status === "paid")
    .reduce((sum, donation) => sum + donation.amount_cents, 0);
  const paidMemberships = paidCommerceOrders.filter((order) =>
    order.order_items?.some((item) => item.item_type === "membership"),
  ).length;

  return (
    <main className="admin-page printable-report">
      <ReportPrintHeader title={title} />
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>Reports</h1>
        </div>
        <Link className="admin-home" href="/admin">Back to admin</Link>
      </header>
      <nav className="report-picker" aria-label="Choose a report">
          {reportOptions.map(([value, label]) => (
            <Link
              key={value}
              className={selected === value ? "button button-primary" : "button"}
              aria-current={selected === value ? "page" : undefined}
              href={value === "overview" ? "/admin/reports" : `/admin/reports?report=${value}`}
            >
              {label}
            </Link>
          ))}
          {can(access, "scholarships") ? (
            <Link className="button" href="/admin/reports/scholarships">
              Scholarships
            </Link>
          ) : null}
      </nav>
      <ReportPrintControls />
      {(selected === "overview" || selected === "revenue") && (
        <h2 className="no-print">{title}</h2>
      )}
      {selected === "overview" && <section className="report-grid">
        <article>
          <span>Catalog items</span>
          <strong>{catalogCount ?? 0}</strong>
        </article>
        <article>
          <span>Published offerings</span>
          <strong>{publishedCount ?? 0}</strong>
        </article>
        <article>
          <span>Registration drafts</span>
          <strong>{drafts}</strong>
        </article>
        <article>
          <span>Confirmed registrations</span>
          <strong>{confirmed}</strong>
        </article>
        <article>
          <span>Issued tickets</span>
          <strong>{issuedTickets}</strong>
        </article>
        <article>
          <span>Checked in</span>
          <strong>{checkedInTickets}</strong>
        </article>
        <article>
          <span>Shop & membership revenue</span>
          <strong>
            $
            {(commerceRevenue / 100).toLocaleString("en-US", {
              minimumFractionDigits: 2,
            })}
          </strong>
        </article>
        <article>
          <span>Class & camp tuition</span>
          <strong>
            ${
              (registrationRevenue / 100).toLocaleString("en-US", {
                minimumFractionDigits: 2,
              })
            }
          </strong>
        </article>
        <article>
          <span>Donations received</span>
          <strong>
            ${
              (donationRevenue / 100).toLocaleString("en-US", {
                minimumFractionDigits: 2,
              })
            }
          </strong>
        </article>
        <article>
          <span>Paid memberships</span>
          <strong>{paidMemberships}</strong>
        </article>
      </section>}
      {selected === "orders" && <section className="report-section">
        <div className="report-heading">
          <div>
            <p className="eyebrow">Commerce</p>
            <h2>Recent shop & membership orders</h2>
          </div>
        </div>
        {orderRows.length ? (
          <div className="roster-table">
            <div className="roster-head">
              <span>Items</span>
              <span>Type</span>
              <span>Status</span>
              <span>Amount</span>
              <span>Purchased</span>
            </div>
            {orderRows.map((order) => (
              <div className="roster-row" key={order.id}>
                <strong>
                  {order.order_items
                    ?.map(
                      (item) =>
                        `${item.quantity ?? 1} × ${item.title ?? "Item"}`,
                    )
                    .join(", ") || "Allens Lane order"}
                </strong>
                <span>
                  {[
                    ...new Set(
                      order.order_items?.map((item) => item.item_type) ?? [],
                    ),
                  ].join(", ") || "—"}
                </span>
                <span>{order.status.replace("_", " ")}</span>
                <span>${(order.subtotal_cents / 100).toFixed(2)}</span>
                <span>
                  {new Intl.DateTimeFormat("en-US", {
                    dateStyle: "medium",
                  }).format(new Date(order.created_at))}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="admin-empty">
            Shop and membership orders will appear here after payment.
          </p>
        )}
      </section>}
      {selected === "tickets" && <section className="report-section">
        <div className="report-heading">
          <div>
            <p className="eyebrow">Ticketing</p>
            <h2>Recent ticket activity</h2>
          </div>
          <Link href="/admin/check-in">Open check-in</Link>
        </div>
        {ticketRows.length ? (
          <div className="roster-table">
            <div className="roster-head">
              <span>Ticket code</span>
              <span>Event</span>
              <span>Tier</span>
              <span>Status</span>
              <span>Issued</span>
            </div>
            {ticketRows.map((ticket) => (
              <div className="roster-row" key={ticket.id}>
                <strong>{ticket.ticket_code}</strong>
                <span>
                  {ticket.ticket_types?.catalog_sessions?.catalog_items
                    ?.title ?? "—"}
                </span>
                <span>{ticket.ticket_types?.name ?? "—"}</span>
                <span>{ticket.status.replace("_", " ")}</span>
                <span>
                  {new Intl.DateTimeFormat("en-US", {
                    dateStyle: "medium",
                  }).format(new Date(ticket.created_at))}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="admin-empty">
            Ticket sales and check-ins will appear here after event checkout
            begins.
          </p>
        )}
      </section>}
      {selected === "registrations" && <section className="report-section">
        <div className="report-heading">
          <div>
            <p className="eyebrow">Registration roster</p>
            <h2>Latest registrations</h2>
          </div>
        </div>
        {rows.length ? (
          <div className="roster-table">
            <div className="roster-head">
              <span>Participant</span>
              <span>Offering</span>
              <span>Program</span>
              <span>Status</span>
              <span>Created</span>
            </div>
            {rows.map((row) => (
              <div className="roster-row" key={row.id}>
                <strong>
                  {row.participants
                    ? `${row.participants.first_name ?? ""} ${row.participants.last_name ?? ""}`.trim()
                    : "—"}
                </strong>
                <span>{row.catalog_items?.title ?? "—"}</span>
                <span>{row.catalog_items?.item_type ?? "—"}</span>
                <span className="registration-status">
                  {row.status.replace("_", " ")}
                </span>
                <span>
                  {new Intl.DateTimeFormat("en-US", {
                    dateStyle: "medium",
                  }).format(new Date(row.created_at))}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="admin-empty">
            Registrations will appear here as customers begin their class and
            camp intake.
          </p>
        )}
      </section>}
      {selected === "revenue" && (
        <section className="report-section" aria-label="Revenue activity">
          {revenue.length ? (
            <div className="roster-table">
              <div className="roster-head">
                <span>Description</span><span>Source</span><span>Status</span><span>Amount</span><span>Date</span>
              </div>
              {revenue.map((entry) => (
                <div className="roster-row" key={`${entry.source}-${entry.id}`}>
                  <strong>{entry.description}</strong>
                  <span>{entry.source}</span>
                  <span>{entry.status}</span>
                  <span>{new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(entry.amount_cents / 100)}</span>
                  <span>{new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" }).format(new Date(entry.created_at))}</span>
                </div>
              ))}
            </div>
          ) : <p className="admin-empty">No revenue activity to display.</p>}
        </section>
      )}
    </main>
  );
}

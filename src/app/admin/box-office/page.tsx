import Link from "next/link";
import { redirect } from "next/navigation";
import { sellBoxOfficeTickets } from "@/app/admin/box-office-actions";
import {
  BOX_OFFICE_PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  eventDateTime,
  getUpcomingEventDates,
  money,
} from "@/lib/box-office";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";
import { can } from "@/lib/permissions";
import { formatEventWhen } from "@/lib/event-times";

export const instant = false;

const easternDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
});

type SaleRow = {
  id: string;
  status: string;
  total_cents: number;
  payment_method: string | null;
  buyer_name: string | null;
  created_at: string;
  sales_channel: string;
  catalog_sessions: { catalog_items?: { title?: string } | null } | null;
};

export default async function BoxOfficePage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string; message?: string; error?: string }>;
}) {
  const { session: selectedSessionId, message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/admin/box-office");
  const access = await requirePagePermission(supabase, claims.claims.sub, "box_office");

  const dates = await getUpcomingEventDates(supabase, { includeUnticketed: true });
  const selected = dates.find((date) => date.sessionId === selectedSessionId) ??
    dates.find((date) => date.status === "published") ?? dates[0];

  const { data: recent } = await supabase
    .from("ticket_orders")
    .select(
      "id,status,total_cents,payment_method,buyer_name,created_at,sales_channel,catalog_sessions(catalog_items(title))",
    )
    .in("sales_channel", ["box_office", "exchange"])
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = (recent ?? []) as unknown as SaleRow[];
  const today = easternDay.format(new Date());
  const todays = rows.filter(
    (row) =>
      row.status === "paid" &&
      easternDay.format(new Date(row.created_at)) === today,
  );
  const drawer = new Map<string, { count: number; cents: number }>();
  for (const row of todays) {
    const key = row.payment_method ?? "none";
    const current = drawer.get(key) ?? { count: 0, cents: 0 };
    drawer.set(key, {
      count: current.count + 1,
      cents: current.cents + row.total_cents,
    });
  }
  const recentSales = rows
    .filter((row) => row.sales_channel === "box_office")
    .slice(0, 25);

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>Box office</h1>
        </div>
        <div>
          <Link className="button" href={selected ? `/admin/box-office/pos?session=${selected.sessionId}` : "/admin/box-office/pos"}>
            Open mobile POS
          </Link>
          <Link className="admin-home" href="/admin/ticket-orders">
            Ticket orders
          </Link>
          <Link className="button button-primary" href="/admin/check-in">
            Open check-in
          </Link>
        </div>
      </header>
      <p className="admin-page-intro">
        Sell tickets in person or over the phone. Cash, check, other card
        readers and complimentary tickets are issued right away. Card through
        Stripe opens Stripe&apos;s checkout on this screen for the customer to
        enter their card.
      </p>
      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}

      <form className="box-office-picker" method="get">
        <label>
          Event and date
          <select defaultValue={selected?.sessionId ?? ""} name="session">
            <option value="">Choose an event date</option>
            {dates.map((date) => (
              <option key={date.sessionId} value={date.sessionId}>
                {date.title} ·{" "}
                {formatEventWhen({ starts_at: date.startsAt, doors_open_at: date.doorsOpenAt })}
                {date.status !== "published" ? " (not published)" : ""}
                {!date.ticketTypes.length ? " (no active ticket tiers)" : ""}
              </option>
            ))}
          </select>
        </label>
        <button className="button">Choose</button>
      </form>
      {!dates.length ? (
        <p className="admin-empty">
          There are no upcoming events to select.
        </p>
      ) : null}

      {selected && !selected.ticketTypes.length && (
        <section className="admin-empty">
          <h2>{selected.title}</h2>
          <p>This event is selectable, but it needs an active ticket tier before staff can sell tickets.</p>
          {can(access, "catalog") && (
            <Link className="button" href={`/admin/events/${selected.eventId}`}>Edit event ticket tiers</Link>
          )}
        </section>
      )}
      {selected && selected.ticketTypes.length > 0 ? (
        <form action={sellBoxOfficeTickets} className="admin-form box-office-form">
          <input name="sessionId" type="hidden" value={selected.sessionId} />
          <h2>
            {selected.title}
            <small className="admin-row-note">
              {formatEventWhen({ starts_at: selected.startsAt, doors_open_at: selected.doorsOpenAt })}
              {selected.location ? ` · ${selected.location}` : ""}
            </small>
          </h2>
          <div className="box-office-tiers">
            {selected.ticketTypes.map((type) => (
              <label key={type.id}>
                <input name="ticketTypeId" type="hidden" value={type.id} />
                <span>
                  <strong>{type.name}</strong>
                  <small>
                    {money.format(type.price_cents / 100)}
                    {type.capacity === null
                      ? " · no limit"
                      : ` · ${type.capacity} left`}
                  </small>
                </span>
                <input
                  aria-label={`${type.name} quantity`}
                  defaultValue={0}
                  disabled={type.capacity === 0}
                  max={Math.min(50, type.capacity ?? 50)}
                  min={0}
                  name={`quantity-${type.id}`}
                  type="number"
                />
              </label>
            ))}
          </div>
          <div className="admin-form-grid">
            <label>
              Buyer name
              <input autoComplete="off" maxLength={200} name="buyerName" placeholder="Optional" />
            </label>
            <label>
              Buyer email
              <input
                autoComplete="off"
                maxLength={320}
                name="buyerEmail"
                placeholder="Optional, needed for Stripe"
                type="email"
              />
            </label>
          </div>
          <fieldset className="box-office-payment">
            <legend>Payment</legend>
            {BOX_OFFICE_PAYMENT_METHODS.map((method, index) => (
              <label key={method.value}>
                <input
                  defaultChecked={index === 0}
                  name="paymentMethod"
                  type="radio"
                  value={method.value}
                />
                {method.label}
              </label>
            ))}
          </fieldset>
          <label>
            Note
            <textarea maxLength={1000} name="note" placeholder="Optional, for example a check number" rows={2} />
          </label>
          <p className="small-note">
            If the email matches an Allens Lane account, the tickets also
            appear in that account. Ticket codes are emailed when an email is
            given.
          </p>
          <button className="button button-primary">Complete sale</button>
        </form>
      ) : null}

      <section className="admin-review">
        <h2>Today at the box office</h2>
        {todays.length ? (
          <dl className="box-office-drawer">
            {[...drawer.entries()].map(([method, totals]) => (
              <div key={method}>
                <dt>{PAYMENT_METHOD_LABELS[method] ?? method}</dt>
                <dd>
                  {money.format(totals.cents / 100)}
                  <small> · {totals.count} sale{totals.count === 1 ? "" : "s"}</small>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>No box office sales or exchanges yet today.</p>
        )}
        <p className="small-note">
          Totals include exchange differences collected today. Voided sales
          are not counted.
        </p>
      </section>

      <section className="admin-table box-office-table">
        <div className="admin-table-head">
          <span>Event</span>
          <span>Buyer</span>
          <span>Payment</span>
          <span>Total</span>
          <span>Status</span>
        </div>
        {recentSales.length ? (
          recentSales.map((row) => (
            <div className="admin-table-row" key={row.id}>
              <strong>
                <Link href={`/admin/ticket-orders/${row.id}`}>
                  {row.catalog_sessions?.catalog_items?.title ?? "Allens Lane event"}
                </Link>
                <small className="admin-row-note">
                  {eventDateTime.format(new Date(row.created_at))}
                </small>
              </strong>
              <span>{row.buyer_name ?? "Walk-up"}</span>
              <span>{PAYMENT_METHOD_LABELS[row.payment_method ?? "none"]}</span>
              <span>{money.format(row.total_cents / 100)}</span>
              <span>
                <i
                  className={`status-dot ${row.status === "paid" ? "published" : "draft"}`}
                />
                {row.status.replace("_", " ")}
              </span>
            </div>
          ))
        ) : (
          <p className="admin-empty">Box office sales will appear here.</p>
        )}
      </section>
    </main>
  );
}

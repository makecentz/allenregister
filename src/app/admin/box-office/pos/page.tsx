import Link from "next/link";
import { redirect } from "next/navigation";
import { getUpcomingEventDates } from "@/lib/box-office";
import { formatEventWhen } from "@/lib/event-times";
import { requirePagePermission } from "@/lib/staff-access";
import { createClient } from "@/lib/supabase/server";
import { PosSale } from "./pos-sale";

export const instant = false;

export default async function MobileBoxOffice({
  searchParams,
}: {
  searchParams: Promise<{ session?: string; order?: string; message?: string; error?: string }>;
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login?next=/admin/box-office/pos");
  await requirePagePermission(supabase, data.claims.sub, "box_office");
  const { session, order, message, error } = await searchParams;
  const dates = await getUpcomingEventDates(supabase, { includeUnticketed: true });
  const sellable = dates.filter((date) => date.ticketTypes.some((tier) => tier.capacity !== 0));
  const selected = sellable.find((date) => date.sessionId === session) ??
    sellable.find((date) => date.status === "published") ?? sellable[0];
  const orderId = typeof order === "string" && /^[a-f0-9-]{36}$/i.test(order) ? order : null;

  return (
    <main className="admin-page pos-page">
      <header className="admin-header">
        <div><p className="eyebrow">Allens Lane box office</p><h1>Mobile POS</h1></div>
        <Link className="button" href="/admin/box-office">Back to box office</Link>
      </header>
      {message && <p className="success-message" role="status">{message}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {orderId && <p><Link className="button" href={`/admin/ticket-orders/${orderId}`}>View ticket order</Link></p>}
      {selected ? <PosSale
        key={orderId ?? selected.sessionId}
        dates={sellable.map((date) => ({
          ...date,
          when: formatEventWhen({ starts_at: date.startsAt, doors_open_at: date.doorsOpenAt }),
        }))}
        initialSession={selected.sessionId}
      /> : <p className="admin-empty">No upcoming event dates have tickets available for sale.</p>}
    </main>
  );
}

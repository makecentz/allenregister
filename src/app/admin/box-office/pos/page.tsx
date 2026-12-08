import Link from "next/link";
import { redirect } from "next/navigation";
import { getUpcomingEventDates } from "@/lib/box-office";
import { formatEventWhen } from "@/lib/event-times";
import { can } from "@/lib/permissions";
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
  const access = await requirePagePermission(supabase, data.claims.sub, "box_office");
  const { session, order, message, error } = await searchParams;
  const dates = await getUpcomingEventDates(supabase, { includeUnticketed: true }).catch((error: unknown) => {
    console.error("Could not load Mobile POS event dates", error);
    return null;
  });
  const selected = dates?.find((date) => date.sessionId === session) ??
    dates?.find((date) => date.status === "published") ?? dates?.[0];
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
      {selected && dates ? <PosSale
        key={orderId ?? selected.sessionId}
        dates={dates.map((date) => ({
          ...date,
          when: formatEventWhen({ starts_at: date.startsAt, doors_open_at: date.doorsOpenAt }),
        }))}
        initialSession={selected.sessionId}
        canEditEvents={can(access, "catalog")}
      /> : dates === null
        ? <p className="form-error" role="alert">Event dates couldn’t be loaded. <Link href="/admin/box-office/pos">Try again</Link>.</p>
        : <p className="admin-empty">There are no upcoming event dates in the catalog.</p>}
    </main>
  );
}

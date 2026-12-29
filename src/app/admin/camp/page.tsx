import Link from "next/link";
import { redirect } from "next/navigation";
import { CampRegistrationSwitch } from "@/components/camp-registration-switch";
import { aftercarePriceCents, campRegistrationOpen, formatDateRange } from "@/lib/camp";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";

export const instant = false;

// Camp years, newest first. Each year opens to its weeks.
export default async function AdminCampPage({ searchParams }: { searchParams: Promise<{ message?: string; error?: string }> }) {
  const { message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login?next=/admin/camp");
  await requirePagePermission(supabase, user.sub, "catalog");
  const [{ data: years }, { data: weeks }] = await Promise.all([
    supabase.from("camp_seasons").select("*").order("year", { ascending: false }),
    supabase
      .from("catalog_items")
      .select("id,title,status,starts_on,ends_on,price_cents,metadata,camp_season_id")
      .eq("item_type", "camp")
      .order("starts_on", { ascending: true, nullsFirst: false }),
  ]);
  const weeksByYear = new Map<string, NonNullable<typeof weeks>>();
  for (const week of weeks ?? []) {
    if (!week.camp_season_id) continue;
    weeksByYear.set(week.camp_season_id, [...(weeksByYear.get(week.camp_season_id) ?? []), week]);
  }
  const unassigned = (weeks ?? []).filter((week) => !week.camp_season_id && week.status !== "archived");

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>Summer camp</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin">Catalog</Link>
          <Link className="admin-home" href="/admin/camp/campers">Camper forms</Link>
          <Link className="button button-primary" href="/admin/camp/years/new">Add camp year</Link>
        </div>
      </header>
      {message ? <p className="admin-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
      <section className="admin-table camp-years-table">
        <div className="admin-table-head">
          <span>Camp year</span>
          <span>Status</span>
          <span>Dates</span>
          <span>Weeks</span>
          <span>Action</span>
        </div>
        {years?.length ? (
          years.map((year) => {
            const list = (weeksByYear.get(year.id) ?? []).filter((week) => week.status !== "archived");
            const first = list.find((week) => week.starts_on)?.starts_on ?? null;
            const last = list.map((week) => week.ends_on).filter(Boolean).sort().at(-1) ?? null;
            return (
              <div className="admin-table-row" key={year.id}>
                <strong>
                  <Link href={`/admin/camp/years/${year.id}`}>{year.title}</Link>
                </strong>
                <span>
                  <i className={`status-dot ${year.status}`} />
                  {year.status}
                </span>
                <span>{formatDateRange(first, last) || "—"}</span>
                <span>{list.length}</span>
                <div className="camp-year-actions">
                  <CampRegistrationSwitch open={campRegistrationOpen(year)} seasonId={year.id} title={year.title} />
                  <Link className="admin-home" href={`/admin/camp/years/${year.id}`}>Open</Link>
                </div>
              </div>
            );
          })
        ) : (
          <p className="admin-empty">No camp years yet. Add one, then add its weeks.</p>
        )}
      </section>
      {unassigned.length ? (
        <>
          <h2 className="admin-section-title">Weeks without a camp year</h2>
          <p className="small-note">Open a week and choose its camp year to file it under that summer.</p>
          <section className="admin-table">
            <div className="admin-table-head">
              <span>Camp week</span>
              <span>Status</span>
              <span>Week dates</span>
              <span>Tuition / aftercare</span>
              <span>Action</span>
            </div>
            {unassigned.map((item) => (
              <div className="admin-table-row" key={item.id}>
                <strong>{item.title}</strong>
                <span>
                  <i className={`status-dot ${item.status}`} />
                  {item.status}
                </span>
                <span>{formatDateRange(item.starts_on, item.ends_on) || "—"}</span>
                <span>
                  ${(item.price_cents / 100).toFixed(2)} / $
                  {(aftercarePriceCents(item.metadata as Record<string, unknown> | null) / 100).toFixed(2)}
                </span>
                <Link className="admin-home" href={`/admin/camp/${item.id}`}>Edit</Link>
              </div>
            ))}
          </section>
        </>
      ) : null}
    </main>
  );
}

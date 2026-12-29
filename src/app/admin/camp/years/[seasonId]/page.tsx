import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { updateCampYear } from "@/app/admin/actions";
import { AdminCampYearForm } from "@/components/admin-camp-year-form";
import { CampRosterSection } from "@/components/camp-roster-section";
import { loadCampYearRosters } from "@/lib/camp-roster-data";
import { CAMP_YEAR_COLUMNS, aftercarePriceCents, formatDateRange, type CampYear } from "@/lib/camp";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";

export const instant = false;

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

// One camp summer: its public details, and every week under it.
export default async function CampYearPage({
  params,
  searchParams,
}: {
  params: Promise<{ seasonId: string }>;
  searchParams: Promise<{ message?: string; error?: string; week?: string; group?: string; include?: string }>;
}) {
  const { seasonId } = await params;
  const { message, error, week, group, include } = await searchParams;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect(`/login?next=/admin/camp/years/${seasonId}`);
  await requirePagePermission(supabase, user.sub, "catalog");
  const { data: year } = await supabase.from("camp_seasons").select(CAMP_YEAR_COLUMNS).eq("id", seasonId).maybeSingle();
  if (!year) notFound();
  const { data: weeks } = await supabase
    .from("catalog_items")
    .select("id,title,status,starts_on,ends_on,price_cents,capacity,metadata")
    .eq("item_type", "camp")
    .eq("camp_season_id", seasonId)
    .order("starts_on", { ascending: true, nullsFirst: false });
  const ids = (weeks ?? []).map((week) => week.id);
  const { data: registrations } = ids.length
    ? await supabase.from("registrations").select("catalog_item_id,status").in("catalog_item_id", ids).eq("status", "confirmed")
    : { data: [] };
  const roster = await loadCampYearRosters(supabase, seasonId, {
    weekId: week || undefined,
    ageGroup: group || undefined,
    includeUnpaid: include === "unpaid",
    includeEmpty: true,
  });
  const confirmed = new Map<string, number>();
  for (const row of registrations ?? []) confirmed.set(row.catalog_item_id, (confirmed.get(row.catalog_item_id) ?? 0) + 1);

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>{(year as CampYear).title}</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin/camp">← Summer camp</Link>
          <Link className="button" href={`/admin/camp/years/${seasonId}/locations`}>AM / PM locations</Link>
          <Link className="button button-primary" href={`/admin/camp/new?year=${seasonId}`}>Add week</Link>
        </div>
      </header>
      {message ? <p className="admin-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
      <section className="admin-table camp-weeks-table">
        <div className="admin-table-head">
          <span>Camp week</span>
          <span>Status</span>
          <span>Week dates</span>
          <span>Tuition / aftercare</span>
          <span>Campers</span>
          <span>Action</span>
        </div>
        {weeks?.length ? (
          weeks.map((week) => (
            <div className="admin-table-row" key={week.id}>
              <strong>{week.title}</strong>
              <span>
                <i className={`status-dot ${week.status}`} />
                {week.status}
              </span>
              <span>{formatDateRange(week.starts_on, week.ends_on) || "—"}</span>
              <span>
                {money(week.price_cents)} / {money(aftercarePriceCents(week.metadata as Record<string, unknown> | null))}
              </span>
              <span>
                {confirmed.get(week.id) ?? 0}
                {week.capacity ? ` of ${week.capacity}` : ""}
              </span>
              <Link className="admin-home" href={`/admin/camp/${week.id}`}>Edit</Link>
            </div>
          ))
        ) : (
          <p className="admin-empty">No weeks in this camp year yet. Use Add week to create the first one.</p>
        )}
      </section>
      <CampRosterSection filter={{ week, group, include }} groups={roster.groups} times={roster.times} seasonId={seasonId} weeks={roster.weeks} />
      <h2 className="admin-section-title">Camp year details</h2>
      <p className="small-note">These details appear at the top of the public camp page while this is the current camp year.</p>
      <AdminCampYearForm action={updateCampYear} year={year as CampYear} />
    </main>
  );
}

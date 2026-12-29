import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CampLocationForm } from "@/components/camp-location-form";
import { formatDateRange } from "@/lib/camp";
import { loadCampLocations } from "@/lib/camp-location-data";
import { chartForWeek } from "@/lib/camp-locations";
import { rosterWeekLabel } from "@/lib/camp-roster";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";

export const instant = false;

// Where each age group is, morning and afternoon: one chart for the whole
// summer, with changes for single weeks.
export default async function CampLocationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ seasonId: string }>;
  searchParams: Promise<{ week?: string; message?: string }>;
}) {
  const { seasonId } = await params;
  const { week: weekId, message } = await searchParams;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect(`/login?next=/admin/camp/years/${seasonId}/locations`);
  await requirePagePermission(supabase, user.sub, "catalog");
  const { data: year } = await supabase.from("camp_seasons").select("id,title").eq("id", seasonId).maybeSingle();
  if (!year) notFound();
  const { data: weeks } = await supabase
    .from("catalog_items")
    .select("id,title,starts_on,ends_on")
    .eq("item_type", "camp")
    .eq("camp_season_id", seasonId)
    .neq("status", "archived")
    .order("starts_on", { ascending: true, nullsFirst: false });
  const week = weekId ? weeks?.find((entry) => entry.id === weekId) : null;
  if (weekId && !week) notFound();
  const { charts, times } = await loadCampLocations(supabase, seasonId);
  const { assignments, ownChart } = chartForWeek(charts, week?.id ?? null);
  const page = `/admin/camp/years/${seasonId}/locations`;

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">{year.title}</p>
          <h1>AM / PM locations</h1>
        </div>
        <div>
          <Link className="admin-home" href={`/admin/camp/years/${seasonId}`}>← Back to the camp year</Link>
          <Link
            className="button"
            href={`/admin/camp/years/${seasonId}/class-chart${week ? `?week=${week.id}` : ""}`}
            target="_blank"
          >
            Print class charts
          </Link>
        </div>
      </header>
      <p className="admin-page-intro">
        Choose where each age group is every morning and afternoon. The whole-summer chart fills in every week. Pick a
        week to change that week only.
      </p>
      {message ? <p className="admin-message">{message}</p> : null}
      <nav aria-label="Chart to edit" className="location-weeks">
        <Link aria-current={week ? undefined : "page"} href={page}>Whole summer</Link>
        {(weeks ?? []).map((entry) => (
          <Link
            aria-current={entry.id === week?.id ? "page" : undefined}
            href={`${page}?week=${entry.id}`}
            key={entry.id}
          >
            {rosterWeekLabel(entry.title).split(":")[0]}
            {charts.some((chart) => chart.catalog_item_id === entry.id) ? " · changed" : ""}
          </Link>
        ))}
      </nav>
      {week ? (
        <p>
          <strong>
            {rosterWeekLabel(week.title)} · {formatDateRange(week.starts_on, week.ends_on)}.
          </strong>{" "}
          {ownChart
            ? "This week has its own chart, so changes to the summer chart don't reach it."
            : "This week follows the summer chart. Saving a change here affects this week only."}
        </p>
      ) : null}
      <CampLocationForm
        initial={assignments}
        key={`${week?.id ?? "summer"}-${JSON.stringify(assignments)}`}
        ownChart={ownChart}
        seasonId={seasonId}
        times={times}
        weekId={week?.id ?? null}
      />
    </main>
  );
}

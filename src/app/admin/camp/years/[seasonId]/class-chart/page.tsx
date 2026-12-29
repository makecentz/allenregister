import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { SheetBrand } from "@/components/sheet-brand";
import { CAMP_AGE_GROUPS, formatDateRange } from "@/lib/camp";
import { CAMP_LOCATIONS, CAMP_PERIODS, CAMP_WEEKDAYS } from "@/lib/camp-locations";
import { rosterWeekLabel } from "@/lib/camp-roster";
import { loadCampYearRosters } from "@/lib/camp-roster-data";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";
import "../roster/roster-print.css";

export const instant = false;

// Printable class charts: one landscape page per camp week showing which age
// group is in each location, morning and afternoon, and who is in each group.
export default async function CampClassChartPage({
  params,
  searchParams,
}: {
  params: Promise<{ seasonId: string }>;
  searchParams: Promise<{ week?: string }>;
}) {
  const { seasonId } = await params;
  const { week } = await searchParams;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect(`/login?next=/admin/camp/years/${seasonId}/class-chart`);
  await requirePagePermission(supabase, user.sub, ["catalog", "attendance"]);
  const { data: year } = await supabase.from("camp_seasons").select("id,title").eq("id", seasonId).maybeSingle();
  if (!year) notFound();
  const { weeks, groups, times } = await loadCampYearRosters(supabase, seasonId, {
    weekId: week || undefined,
    includeEmpty: true,
  });
  const shown = weeks.filter((entry) => !week || entry.id === week);

  return (
    <main className="roster-print">
      <div className="roster-print-controls no-print">
        <p>
          {shown.length} class chart{shown.length === 1 ? "" : "s"} for {year.title}. Choose &quot;Save as PDF&quot; in
          the print window to download.
        </p>
        <PrintButton label="Print / Save PDF" />
      </div>
      {shown.length ? (
        shown.map((entry) => {
          const inWeek = groups.filter((group) => group.week.id === entry.id);
          const noGroup = inWeek.find((group) => group.ageGroup === null)?.campers ?? [];
          const unset = inWeek.filter((group) =>
            group.locations && CAMP_PERIODS.some((period) => group.locations![period].some((place) => !place)),
          );
          return (
            <section className="roster-sheet" key={entry.id}>
              <SheetBrand title={year.title} />
              <table className="class-chart">
                <thead>
                  <tr className="roster-title-row">
                    <th colSpan={11}>
                      <span>{rosterWeekLabel(entry.title)}</span>
                      <span>{formatDateRange(entry.starts_on, entry.ends_on)}</span>
                      <span>Class chart</span>
                    </th>
                  </tr>
                  <tr>
                    <th rowSpan={2}>Location</th>
                    {CAMP_WEEKDAYS.map((day) => (
                      <th colSpan={2} key={day}>{day}</th>
                    ))}
                  </tr>
                  <tr>
                    {CAMP_WEEKDAYS.flatMap((day) =>
                      CAMP_PERIODS.map((period) => (
                        <th className={period === "am" ? "roster-dropoff" : "roster-pickup"} key={`${day}-${period}`}>
                          {period.toUpperCase()}
                        </th>
                      )),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {CAMP_LOCATIONS.map((location) => (
                    <tr key={location}>
                      <th>{location}</th>
                      {CAMP_WEEKDAYS.flatMap((day, index) =>
                        CAMP_PERIODS.map((period) => {
                          const group = inWeek.find((item) => item.locations?.[period][index] === location);
                          return <td key={`${day}-${period}`}>{group ? `Ages ${group.ageGroup}` : ""}</td>;
                        }),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="small-note">
                AM {times.am} · PM {times.pm}
                {unset.length ? ` · Locations still to set: ages ${unset.map((group) => group.ageGroup).join(", ")}` : ""}
              </p>
              <table className="class-chart-names">
                <thead>
                  <tr>
                    {CAMP_AGE_GROUPS.map((ageGroup) => (
                      <th key={ageGroup}>
                        Ages {ageGroup} ({inWeek.find((group) => group.ageGroup === ageGroup)?.campers.length ?? 0})
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {CAMP_AGE_GROUPS.map((ageGroup) => {
                      const campers = inWeek.find((group) => group.ageGroup === ageGroup)?.campers ?? [];
                      return (
                        <td key={ageGroup}>
                          {campers.length ? (
                            <ol>
                              {campers.map((camper) => (
                                <li key={camper.registrationId}>
                                  {camper.childFirstName} {camper.childLastName}
                                </li>
                              ))}
                            </ol>
                          ) : (
                            "No campers yet"
                          )}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
              {noGroup.length ? (
                <p className="small-note">
                  No age group yet:{" "}
                  {noGroup.map((camper) => `${camper.childFirstName} ${camper.childLastName}`).join(", ")}
                </p>
              ) : null}
            </section>
          );
        })
      ) : (
        <p className="admin-empty">No camp weeks to show yet.</p>
      )}
    </main>
  );
}

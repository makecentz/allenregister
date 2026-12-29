import { notFound, redirect } from "next/navigation";
import { GroupLocationsTable } from "@/components/group-locations-table";
import { PrintButton } from "@/components/print-button";
import { SheetBrand } from "@/components/sheet-brand";
import { CAMP_GROUP_CAPACITY, formatDateRange } from "@/lib/camp";
import { ageGroupLabel, rosterWeekLabel } from "@/lib/camp-roster";
import { loadCampYearRosters } from "@/lib/camp-roster-data";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";
import "./roster-print.css";

export const instant = false;

const DAYS = ["M", "TU", "WED", "THU", "FRI"];
// Room to write in late sign-ups, up to a full group so the sheet stays on
// one page.
const blankRows = (campers: number) => Math.max(0, Math.min(3, CAMP_GROUP_CAPACITY - campers));

// Printable sign-in sheets: one landscape page per camp week and age group,
// with drop-off and pick-up boxes for each day and a notes column.
export default async function CampRosterPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ seasonId: string }>;
  searchParams: Promise<{ week?: string; group?: string; include?: string }>;
}) {
  const { seasonId } = await params;
  const { week, group, include } = await searchParams;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect(`/login?next=/admin/camp/years/${seasonId}`);
  await requirePagePermission(supabase, user.sub, ["catalog", "attendance"]);
  const { data: year } = await supabase.from("camp_seasons").select("id,title").eq("id", seasonId).maybeSingle();
  if (!year) notFound();
  const { groups, times } = await loadCampYearRosters(supabase, seasonId, {
    weekId: week || undefined,
    ageGroup: group || undefined,
    includeUnpaid: include === "unpaid",
    // A single week + age group prints even when empty, as a blank sheet.
    includeEmpty: Boolean(week && group),
  });

  return (
    <main className="roster-print">
      <div className="roster-print-controls no-print">
        <p>
          {groups.length} sheet{groups.length === 1 ? "" : "s"} for {year.title}. Choose &quot;Save as PDF&quot; in the
          print window to download.
        </p>
        <PrintButton label="Print / Save PDF" />
      </div>
      {groups.length ? (
        groups.map((sheet) => (
          <section className="roster-sheet" key={`${sheet.week.id}-${sheet.ageGroup ?? "none"}`}>
            <SheetBrand title={year.title} />
            {sheet.locations ? <GroupLocationsTable locations={sheet.locations} times={times} /> : null}
            <table className="roster-signin">
              <colgroup>
                <col className="roster-day" span={10} />
                <col style={{ width: "13%" }} />
                <col style={{ width: "12%" }} />
                <col style={{ width: "7%" }} />
                <col style={{ width: "8.5%" }} />
                <col />
              </colgroup>
              <thead>
                <tr className="roster-title-row">
                  <th colSpan={15}>
                    <span>{rosterWeekLabel(sheet.week.title)}</span>
                    <span>{formatDateRange(sheet.week.starts_on, sheet.week.ends_on)}</span>
                    <span>{ageGroupLabel(sheet.ageGroup)}</span>
                  </th>
                </tr>
                <tr>
                  <th className="roster-dropoff" colSpan={5}>Drop off time 8:30 AM · Signature</th>
                  <th className="roster-pickup" colSpan={5}>Pick-up time 3:30 PM · Signature</th>
                  <th rowSpan={2}>Child&apos;s Name</th>
                  <th rowSpan={2}>Parent&apos;s Name</th>
                  <th rowSpan={2}>Age Group</th>
                  <th rowSpan={2}>Parent&apos;s Phone Number</th>
                  <th className="roster-note" rowSpan={2}>Note</th>
                </tr>
                <tr>
                  {DAYS.map((day) => (
                    <th className="roster-dropoff roster-day" key={`d-${day}`}>{day}</th>
                  ))}
                  {DAYS.map((day) => (
                    <th className="roster-pickup roster-day" key={`p-${day}`}>{day}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...sheet.campers, ...Array.from({ length: blankRows(sheet.campers.length) }, () => null)].map((camper, index) => (
                  <tr key={camper?.registrationId ?? `blank-${index}`}>
                    {DAYS.map((day) => (
                      <td className="roster-dropoff roster-box" key={`d-${day}`} />
                    ))}
                    {DAYS.map((day) => (
                      <td className="roster-pickup roster-box" key={`p-${day}`} />
                    ))}
                    <td>{camper ? `${camper.childFirstName} ${camper.childLastName}` : ""}</td>
                    <td>{camper?.parentName ?? ""}</td>
                    <td>{camper ? ageGroupLabel(camper.ageGroup) : ""}</td>
                    <td>{camper?.parentPhone ?? ""}</td>
                    <td>{camper?.aftercare ? "Aftercare" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))
      ) : (
        <p className="admin-empty">No campers match these filters yet.</p>
      )}
    </main>
  );
}

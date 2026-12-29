import Link from "next/link";
import { redirect } from "next/navigation";
import { toggleRegistrationAttendance } from "@/app/admin/actions";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";
import { CAMP_AGE_GROUPS } from "@/lib/camp";
import { loadCampLocations } from "@/lib/camp-location-data";
import { CAMP_PERIODS, campWeekday, chartForWeek, groupLocations } from "@/lib/camp-locations";
import { ageGroupLabel } from "@/lib/camp-roster";

export const instant = false;

type RosterRegistration = {
  id: string;
  participant_id: string;
  participants: { first_name?: string; last_name?: string } | null;
};

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{
    offeringId?: string;
    date?: string;
    message?: string;
    error?: string;
  }>;
}) {
  const { offeringId, date, message, error } = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const attendedOn = /^\d{4}-\d{2}-\d{2}$/.test(date ?? "") ? date! : today;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login?next=/admin/attendance");
  await requirePagePermission(supabase, user.sub, "attendance");
  const { data: offerings } = await supabase
    .from("catalog_items")
    .select("id,title,item_type,starts_on,ends_on,camp_season_id")
    .in("item_type", ["class", "camp"])
    .eq("status", "published")
    .order("starts_on", { ascending: true, nullsFirst: false });
  const selectedId =
    offeringId && offerings?.some((offering) => offering.id === offeringId)
      ? offeringId
      : offerings?.[0]?.id;
  const { data: registrations } = selectedId
    ? await supabase
        .from("registrations")
        .select("id,participant_id,participants(first_name,last_name)")
        .eq("catalog_item_id", selectedId)
        .eq("status", "confirmed")
        .order("created_at")
    : { data: [] };
  const roster = (registrations ?? []) as unknown as RosterRegistration[];
  const registrationIds = roster.map((registration) => registration.id);
  const { data: attendance } = registrationIds.length
    ? await supabase
        .from("registration_attendance")
        .select("registration_id")
        .eq("attended_on", attendedOn)
        .in("registration_id", registrationIds)
    : { data: [] };
  const attended = new Set(
    (attendance ?? []).map((record) => record.registration_id),
  );
  const selectedOffering = offerings?.find(
    (offering) => offering.id === selectedId,
  );

  // Camp weeks are split by age group, with where each group is that day.
  const isCamp = selectedOffering?.item_type === "camp";
  const seasonId = isCamp ? selectedOffering.camp_season_id : null;
  const [{ data: profiles }, locations] = await Promise.all([
    isCamp && roster.length
      ? supabase
          .from("camper_profiles")
          .select("participant_id,age_group")
          .in("participant_id", roster.map((registration) => registration.participant_id))
      : { data: [] },
    seasonId ? loadCampLocations(supabase, seasonId) : null,
  ]);
  const groupById = new Map((profiles ?? []).map((profile) => [profile.participant_id, profile.age_group as string | null]));
  const groupOf = (registration: RosterRegistration) => {
    const group = groupById.get(registration.participant_id) ?? null;
    return group && CAMP_AGE_GROUPS.includes(group) ? group : null;
  };
  const inSession =
    (!selectedOffering?.starts_on || attendedOn >= selectedOffering.starts_on) &&
    (!selectedOffering?.ends_on || attendedOn <= selectedOffering.ends_on);
  const weekday = inSession ? campWeekday(attendedOn) : null;
  const chart = locations && selectedId ? chartForWeek(locations.charts, selectedId).assignments : {};
  const sections = isCamp
    ? [...CAMP_AGE_GROUPS, null]
        .map((group) => ({ group, rows: roster.filter((registration) => groupOf(registration) === group) }))
        .filter((section) => section.rows.length)
    : [{ group: null, rows: roster }];
  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>Attendance roster</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin">
            Dashboard
          </Link>
          <Link className="button button-primary" href="/admin/reports">
            Reports
          </Link>
        </div>
      </header>
      <p className="admin-page-intro">
        Mark attendance for confirmed class and camp registrations. Each date is
        tracked independently for a reliable teaching and reporting record.
        {isCamp ? " For camp, take attendance once a day, in the morning." : ""}
      </p>
      {message ? <p className="admin-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
      <form className="attendance-filters" action="/admin/attendance">
        <label>
          Offering
          <select defaultValue={selectedId} name="offeringId">
            {offerings?.map((offering) => (
              <option key={offering.id} value={offering.id}>
                {offering.item_type}: {offering.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input defaultValue={attendedOn} name="date" type="date" />
        </label>
        <button className="button button-primary">Load roster</button>
      </form>
      <section className="report-section">
        <div className="report-heading">
          <div>
            <p className="eyebrow">
              {selectedOffering?.item_type ?? "Program"}
            </p>
            <h2>{selectedOffering?.title ?? "No offering selected"}</h2>
          </div>
          <span>
            {attended.size} of {roster.length} present
          </span>
        </div>
        {seasonId ? (
          <p className="attendance-camp-note">
            {weekday ? null : "Choose a day in this camp week to see locations. "}
            <Link href={`/admin/camp/years/${seasonId}/class-chart?week=${selectedId}`} target="_blank">
              Open this week&apos;s class chart
            </Link>
          </p>
        ) : null}
        {roster.length ? sections.map((section) => (
          <div className="attendance-group" key={section.group ?? "all"}>
          {isCamp ? (
            <div className="attendance-group-heading">
              <h3>{ageGroupLabel(section.group)}</h3>
              {section.group && locations && weekday
                ? CAMP_PERIODS.map((period) => (
                    <span key={period}>
                      <b>{period.toUpperCase()}</b>{" "}
                      {groupLocations(chart, section.group!)[period][weekday - 1] ?? "Location not set"}{" "}
                      <small>{locations.times[period]}</small>
                    </span>
                  ))
                : null}
              <small>
                {section.rows.filter((registration) => attended.has(registration.id)).length} of {section.rows.length} present
              </small>
            </div>
          ) : null}
          <div className="roster-table attendance-table">
            <div className="roster-head">
              <span>Participant</span>
              <span>Attendance date</span>
              <span>Status</span>
              <span>Action</span>
              <span></span>
            </div>
            {section.rows.map((registration) => {
              const present = attended.has(registration.id);
              return (
                <div className="roster-row" key={registration.id}>
                  <strong>
                    {registration.participants
                      ? `${registration.participants.first_name ?? ""} ${registration.participants.last_name ?? ""}`.trim()
                      : "Participant"}
                  </strong>
                  <span>
                    {new Intl.DateTimeFormat("en-US", {
                      dateStyle: "medium",
                    }).format(new Date(`${attendedOn}T12:00:00`))}
                  </span>
                  <span
                    className={
                      present ? "attendance-present" : "attendance-absent"
                    }
                  >
                    {present ? "Present" : "Not marked"}
                  </span>
                  <form action={toggleRegistrationAttendance}>
                    <input
                      name="registrationId"
                      type="hidden"
                      value={registration.id}
                    />
                    <input name="offeringId" type="hidden" value={selectedId} />
                    <input name="attendedOn" type="hidden" value={attendedOn} />
                    <input
                      name="present"
                      type="hidden"
                      value={present ? "false" : "true"}
                    />
                    <button className="button">
                      {present ? "Remove" : "Mark present"}
                    </button>
                  </form>
                  <span />
                </div>
              );
            })}
          </div>
          </div>
        )) : (
          <p className="admin-empty">
            There are no confirmed registrations for this offering yet.
          </p>
        )}
      </section>
    </main>
  );
}

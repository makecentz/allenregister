import Link from "next/link";
import { CAMP_AGE_GROUPS, CAMP_GROUP_CAPACITY, formatDateRange } from "@/lib/camp";
import { CAMP_LOCATIONS_TITLE, GroupLocationsTable } from "@/components/group-locations-table";
import { locationSummary, type CampTimes } from "@/lib/camp-locations";
import {
  CAMP_DAY_LABEL,
  CAMP_TIME_LABEL,
  NO_AGE_GROUP,
  ageGroupLabel,
  rosterWeekLabel,
  type RosterGroup,
  type RosterWeek,
} from "@/lib/camp-roster";

// Roster on the camp year page: one row per camp week and age group, with a
// student count, print (PDF sign-in sheet) and export (CSV) buttons. Click a
// row to see its campers.
export function CampRosterSection({
  seasonId,
  weeks,
  groups,
  times,
  filter,
}: {
  seasonId: string;
  weeks: RosterWeek[];
  groups: RosterGroup[];
  times: CampTimes;
  filter: { week?: string; group?: string; include?: string };
}) {
  const query = new URLSearchParams(
    Object.entries(filter).filter((entry): entry is [string, string] => Boolean(entry[1])),
  ).toString();
  return (
    <section className="camp-roster" id="roster">
      <h2 className="admin-section-title">Roster</h2>
      <form action={`/admin/camp/years/${seasonId}#roster`} className="camp-roster-filters">
        <label>
          Camp week
          <select defaultValue={filter.week ?? ""} name="week">
            <option value="">All weeks</option>
            {weeks.map((week) => (
              <option key={week.id} value={week.id}>
                {rosterWeekLabel(week.title)} · {formatDateRange(week.starts_on, week.ends_on)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Age group
          <select defaultValue={filter.group ?? ""} name="group">
            <option value="">All age groups</option>
            {CAMP_AGE_GROUPS.map((group) => (
              <option key={group} value={group}>
                Ages {group}
              </option>
            ))}
            <option value={NO_AGE_GROUP}>No age group yet</option>
          </select>
        </label>
        <label>
          Show
          <select defaultValue={filter.include ?? ""} name="include">
            <option value="">Paid campers</option>
            <option value="unpaid">Also unpaid registrations</option>
          </select>
        </label>
        <button className="button">Show roster</button>
        <Link
          className="button button-primary"
          href={`/admin/camp/years/${seasonId}/roster${query ? `?${query}` : ""}`}
          target="_blank"
        >
          Print all / Save PDF
        </Link>
        <Link
          className="button"
          href={`/admin/camp/years/${seasonId}/class-chart${filter.week ? `?week=${filter.week}` : ""}`}
          target="_blank"
        >
          Class charts
        </Link>
        <a className="button" download href={`/admin/camp/years/${seasonId}/roster/export${query ? `?${query}` : ""}`}>
          Export all
        </a>
      </form>
      {groups.length ? (
        <div className="camp-roster-list">
          <div className="camp-roster-head">
            <span>Status</span>
            <span>Title</span>
            <span>Dates</span>
            <span>Days</span>
            <span>Time</span>
            <span>{CAMP_LOCATIONS_TITLE}</span>
            <span>Enrolled</span>
            <span>Aftercare</span>
            <span>Roster</span>
            <span>Export</span>
            <span>Email</span>
          </div>
          {groups.map((group) => {
            const groupKey = group.ageGroup ?? NO_AGE_GROUP;
            const rowQuery = new URLSearchParams({
              week: group.week.id,
              group: groupKey,
              ...(filter.include ? { include: filter.include } : {}),
            }).toString();
            const ok = !group.week.status || group.week.status === "published";
            const aftercare = group.campers.filter((camper) => camper.aftercare).length;
            return (
              <details className="camp-roster-item" key={`${group.week.id}-${groupKey}`}>
                <summary className="camp-roster-row">
                  <span className={ok ? "camp-roster-ok" : "camp-roster-off"}>{ok ? "OK" : group.week.status}</span>
                  <strong>
                    {rosterWeekLabel(group.week.title)}: ({group.ageGroup ? `For ${group.ageGroup} Year Olds` : "No age group yet"})
                  </strong>
                  <span>{formatDateRange(group.week.starts_on, group.week.ends_on)}</span>
                  <span>{CAMP_DAY_LABEL}</span>
                  <span>{CAMP_TIME_LABEL}</span>
                  <span className="camp-roster-places">
                    {group.locations ? (
                      <>
                        <span><b>AM</b> {locationSummary(group.locations.am)}</span>
                        <span><b>PM</b> {locationSummary(group.locations.pm)}</span>
                      </>
                    ) : (
                      "—"
                    )}
                  </span>
                  <span className="camp-roster-count">Students: {group.campers.length}
                    {group.ageGroup ? ` of ${CAMP_GROUP_CAPACITY}` : ""}
                    {group.waiting ? ` · ${group.waiting} waiting` : ""}
                  </span>
                  <span>{aftercare}</span>
                  <Link
                    aria-label={`Print roster for ${rosterWeekLabel(group.week.title)}, ${ageGroupLabel(group.ageGroup)}`}
                    className="camp-roster-icon"
                    href={`/admin/camp/years/${seasonId}/roster?${rowQuery}`}
                    target="_blank"
                    title="Print / Save PDF"
                  >
                    <PrintIcon />
                  </Link>
                  <a
                    aria-label={`Download roster for ${rosterWeekLabel(group.week.title)}, ${ageGroupLabel(group.ageGroup)}`}
                    className="camp-roster-icon"
                    download
                    href={`/admin/camp/years/${seasonId}/roster/export?${rowQuery}`}
                    title="Download spreadsheet (CSV)"
                  >
                    <DownloadIcon />
                  </a>
                  <Link
                    aria-label={`Email roster for ${rosterWeekLabel(group.week.title)}, ${ageGroupLabel(group.ageGroup)}`}
                    className="camp-roster-icon"
                    href={`/admin/camp/years/${seasonId}/roster/email?${rowQuery}`}
                    title="Email to instructors and staff"
                  >
                    <SendIcon />
                  </Link>
                </summary>
                {group.locations ? <GroupLocationsTable locations={group.locations} times={times} /> : null}
                {group.campers.length ? (
                  <div className="camp-roster-campers">
                    <div className="camp-roster-campers-head">
                      <span>Child&apos;s name</span>
                      <span>Parent&apos;s name</span>
                      <span>Age group</span>
                      <span>Parent&apos;s phone</span>
                      <span>Note</span>
                    </div>
                    {group.campers.map((camper) => (
                      <div className="camp-roster-campers-row" key={camper.registrationId}>
                        <strong>
                          {camper.childFirstName} {camper.childLastName}
                          {camper.status !== "confirmed" ? <small> ({camper.status.replace("_", " ")})</small> : null}
                        </strong>
                        <span>{camper.parentName ?? "—"}</span>
                        <span>{ageGroupLabel(camper.ageGroup)}</span>
                        <span>
                          {camper.parentPhone ? <a href={`tel:${camper.parentPhone}`}>{camper.parentPhone}</a> : "—"}
                        </span>
                        <span>{camper.aftercare ? "Aftercare" : ""}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="camp-roster-none">No campers in this group yet.</p>
                )}
              </details>
            );
          })}
        </div>
      ) : (
        <p className="admin-empty">No camp weeks match these filters yet.</p>
      )}
    </section>
  );
}

function PrintIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="26" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="26">
      <path d="M6 9V3h12v6" />
      <rect height="8" rx="2" width="20" x="2" y="9" />
      <path d="M6 14h12v7H6z" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="26" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="26">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 7v9M8 12l4 4 4-4" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="26" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="26">
      <path d="M22 2 11 13" />
      <path d="M22 2 15 22l-4-9-9-4z" />
    </svg>
  );
}

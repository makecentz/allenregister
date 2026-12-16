import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatDateRange } from "@/lib/camp";
import { ageGroupLabel, rosterWeekLabel } from "@/lib/camp-roster";
import { loadCampYearRosters } from "@/lib/camp-roster-data";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";
import { emailCampRoster } from "./actions";

export const instant = false;

type Recipient = { kind: string; name: string; email: string };

// Choose instructors and staff to email one week + age group roster to.
export default async function EmailCampRosterPage({
  params,
  searchParams,
}: {
  params: Promise<{ seasonId: string }>;
  searchParams: Promise<{ week?: string; group?: string; include?: string; error?: string }>;
}) {
  const { seasonId } = await params;
  const { week, group, include, error } = await searchParams;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect(`/login?next=/admin/camp/years/${seasonId}`);
  await requirePagePermission(supabase, user.sub, ["catalog", "attendance"]);
  if (!week || !group) notFound();
  const { groups } = await loadCampYearRosters(supabase, seasonId, {
    weekId: week,
    ageGroup: group,
    includeUnpaid: include === "unpaid",
    includeEmpty: true,
  });
  const roster = groups[0];
  if (!roster) notFound();
  const { data } = await supabase.rpc("roster_email_recipients");
  const recipients = (data ?? []) as Recipient[];
  const instructors = recipients.filter((entry) => entry.kind === "instructor");
  const staff = recipients.filter((entry) => entry.kind === "staff");
  const title = `${rosterWeekLabel(roster.week.title)} · ${formatDateRange(roster.week.starts_on, roster.week.ends_on)} · ${ageGroupLabel(roster.ageGroup)}`;

  const list = (entries: Recipient[], empty: React.ReactNode) =>
    entries.length ? (
      <div className="roster-recipient-list">
        {entries.map((entry) => (
          <label key={`${entry.kind}-${entry.email}`}>
            <input name="recipient" type="checkbox" value={entry.email} />
            <span>
              <strong>{entry.name}</strong> {entry.email}
            </span>
          </label>
        ))}
      </div>
    ) : (
      <p className="admin-empty">{empty}</p>
    );

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Camp roster</p>
          <h1>Email roster</h1>
        </div>
        <Link className="admin-home" href={`/admin/camp/years/${seasonId}#roster`}>
          ← Back to the camp year
        </Link>
      </header>
      {error ? <p className="form-error">{error}</p> : null}
      <form action={emailCampRoster} className="admin-form">
        <input name="seasonId" type="hidden" value={seasonId} />
        <input name="week" type="hidden" value={week} />
        <input name="group" type="hidden" value={group} />
        {include ? <input name="include" type="hidden" value={include} /> : null}
        <p>
          <strong>{title}</strong>
          <br />
          {roster.campers.length} camper{roster.campers.length === 1 ? "" : "s"}. The email lists each child, parent, age
          group, parent&apos;s phone and note, with a link to the printable sign-in sheet.
        </p>
        <h2>Instructors</h2>
        {list(
          instructors,
          <>
            No instructors have an email yet. Add one under <Link href="/admin/instructors">Instructors</Link>.
          </>,
        )}
        <h2>Staff</h2>
        {list(staff, "No staff accounts have an email.")}
        <label>
          Other email addresses (optional, separated by commas)
          <input name="extra" placeholder="someone@example.com" />
        </label>
        <label>
          Note to include (optional)
          <textarea name="note" rows={3} />
        </label>
        <button className="button button-primary">Send roster</button>
      </form>
    </main>
  );
}

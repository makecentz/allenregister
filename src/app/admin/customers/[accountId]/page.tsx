import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ageGroupLabel } from "@/lib/camp-roster";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";
import type { CustomerAccount } from "@/lib/account-hold";
import { classHistory, memberStanding, type MembershipRecord, type OldProgram, type RegistrationRecord } from "@/lib/customer-history";
import { AccountFlagPanel } from "./account-flag-panel";
import { CustomerDetailsPanel, DETAIL_COLUMNS, type CustomerDetails } from "./customer-details-panel";

export const instant = false;

type Participant = { id: string; first_name: string; last_name: string; birth_date: string | null; gender: string | null; is_account_holder: boolean };
type CamperProfile = {
  participant_id: string;
  age_group: string | null;
  gender: string | null;
  grade_completed: string | null;
  potty_trained: boolean | null;
  completed_school_year: boolean | null;
  allergies: string | null;
  requires_medication: boolean | null;
  medication_name: string | null;
  medication_dosage: string | null;
  medication_frequency: string | null;
  medication_instructions: string | null;
  physician_name: string | null;
  physician_phone: string | null;
  medical_notes: string | null;
  guardian_name: string;
  guardian_phone: string;
  guardian_email: string | null;
  emergency_name: string;
  emergency_relationship: string | null;
  emergency_phone: string;
  authorized_pickups: string | null;
  friend_requests: string | null;
  behavioral_notes: string | null;
  photo_permission: boolean;
  updated_at: string;
};
type ImportedAccount = {
  first_enrolled_on: string | null;
  last_enrolled_on: string | null;
  tuition_cents: number | null;
  donation_count: number | null;
  donation_cents: number | null;
  last_donation_on: string | null;
  last_donation_cents: number | null;
  membership_level: string | null;
  membership_expires_on: string | null;
};
const money = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
const day = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`))
    : "—";
// The calendar date at the Center, as YYYY-MM-DD.
const localDate = (value: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(value);
const yesNo = (value: boolean | null) => (value === null ? "—" : value ? "Yes" : "No");

// A parent (household account): contact details, their campers with the
// details from the camp form, and everything they've registered for.
export default async function CustomerProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { accountId } = await params;
  const { message, error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(accountId)) notFound();
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect(`/login?next=/admin/customers/${accountId}`);
  await requirePagePermission(supabase, user.sub, "customers");

  const [{ data: profile }, { data: accountRows, error: accountError }] = await Promise.all([
    supabase.from("profiles").select("id,full_name,created_at").eq("id", accountId).maybeSingle(),
    supabase.rpc("find_customer_accounts", { p_account_id: accountId }),
  ]);
  const account = ((accountRows ?? []) as CustomerAccount[])[0];
  // Someone who signed up but never opened their account page has no profile yet.
  if (!profile && !account) notFound();
  const [
    { data: participants },
    { data: camperProfiles },
    { data: registrations, error: registrationError },
    { data: importedRow, error: importedError },
    { data: detailsRow, error: detailsError },
    { data: oldProgramRows, error: oldProgramError },
    { data: membershipRows, error: membershipError },
    { data: donationRows, error: donationError },
  ] = await Promise.all([
    supabase.from("participants").select("id,first_name,last_name,birth_date,gender,is_account_holder").eq("account_id", accountId).order("first_name"),
    supabase.from("camper_profiles").select("*").eq("account_id", accountId).order("updated_at", { ascending: false }),
    supabase
      .from("registrations")
      .select("id,participant_id,status,price_cents,aftercare,created_at,catalog_items(title,item_type,starts_on,ends_on)")
      .eq("account_id", accountId)
      .order("created_at", { ascending: false }),
    supabase
      .from("imported_accounts")
      .select(
        "first_enrolled_on,last_enrolled_on,tuition_cents,donation_count,donation_cents,last_donation_on,last_donation_cents,membership_level,membership_expires_on",
      )
      .eq("account_id", accountId)
      .maybeSingle(),
    supabase.from("customer_details").select(DETAIL_COLUMNS).eq("id", accountId).maybeSingle(),
    supabase
      .from("imported_program_history")
      .select("old_registration_id,person_name,kind,title,session_name,starts_on,ends_on")
      .eq("account_id", accountId)
      .order("starts_on", { ascending: false }),
    supabase.from("memberships").select("status,expires_at,catalog_items(title)").eq("account_id", accountId),
    supabase
      .from("donations")
      .select("amount_cents,created_at")
      .eq("account_id", accountId)
      .eq("status", "paid")
      .order("created_at", { ascending: false }),
  ]);
  const kids = (participants ?? []) as Participant[];
  const camperById = new Map(((camperProfiles ?? []) as CamperProfile[]).map((entry) => [entry.participant_id, entry]));
  const latest = ((camperProfiles ?? []) as CamperProfile[])[0];
  const imported = importedRow as ImportedAccount | null;
  const details = detailsRow as CustomerDetails | null;
  const contactPhone = account?.phone || latest?.guardian_phone;
  const contactEmail = latest?.guardian_email || account?.email;
  const registrationRows = (registrations ?? []) as unknown as RegistrationRecord[];
  const today = localDate(new Date());
  const historyError = registrationError ?? importedError ?? oldProgramError ?? membershipError ?? donationError;

  const standing = memberStanding((membershipRows ?? []) as unknown as MembershipRecord[], imported, today);
  const classes = classHistory(
    registrationRows,
    (oldProgramRows ?? []) as OldProgram[],
    new Map(kids.map((kid) => [kid.id, `${kid.first_name} ${kid.last_name}`])),
    today,
  );
  const enrolled = classes.filter((entry) => entry.enrolled);
  const enrollmentDates = [
    ...enrolled.map((entry) => entry.starts_on),
    imported?.first_enrolled_on,
    imported?.last_enrolled_on,
  ]
    .filter((value): value is string => Boolean(value))
    .sort();
  const tuition =
    (imported?.tuition_cents ?? 0) +
    registrationRows.filter((entry) => entry.status === "confirmed").reduce((sum, entry) => sum + entry.price_cents, 0);

  const donations = (donationRows ?? []) as { amount_cents: number; created_at: string }[];
  const donationCount = (imported?.donation_count ?? 0) + donations.length;
  const donated = (imported?.donation_cents ?? 0) + donations.reduce((sum, entry) => sum + entry.amount_cents, 0);
  const lastDonation = donations[0]
    ? `${money(donations[0].amount_cents)} on ${day(localDate(new Date(donations[0].created_at)))}`
    : imported?.last_donation_cents
      ? `${money(imported.last_donation_cents)} on ${day(imported.last_donation_on)}`
      : "—";

  return (
    <main className="admin-page customer-profile">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Parent profile</p>
          <h1>{profile?.full_name || account?.full_name || "Allens Lane customer"}</h1>
          {historyError ? null : (
            <p className="member-status">
              <span className={`member-badge ${standing.state}`}>{standing.state === "member" ? "Member" : "Not a member"}</span>
              {standing.state === "none"
                ? null
                : `${standing.plan}, ${standing.state === "member" ? "through" : "ended"} ${day(standing.until)}`}
            </p>
          )}
        </div>
        <div>
          <Link className="admin-home" href="/admin/customers">
            ← Customers
          </Link>
          <Link className="button" href={`/admin/account-credit?account=${accountId}`}>
            Account credit
          </Link>
        </div>
      </header>

      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
      {historyError ? (
        <p className="form-error">Membership, classes and giving could not load completely: {historyError.message}</p>
      ) : null}
      {account?.flagged_at ? (
        <p className="form-error">
          This account is flagged to call the office. <a href="#account-flag">See the flag and notes</a>
        </p>
      ) : null}

      <section className="report-grid">
        <article>
          <span>Email</span>
          <strong className="customer-profile-contact">
            {contactEmail ? <a href={`mailto:${contactEmail}`}>{contactEmail}</a> : "—"}
          </strong>
        </article>
        <article>
          <span>Phone</span>
          <strong className="customer-profile-contact">
            {contactPhone ? <a href={`tel:${contactPhone}`}>{contactPhone}</a> : "—"}
          </strong>
        </article>
        <article>
          <span>Campers &amp; participants</span>
          <strong>{kids.length}</strong>
        </article>
        <article>
          <span>Classes taken</span>
          <strong>{enrolled.length}</strong>
        </article>
      </section>

      <h2 className="admin-section-title">Customer details</h2>
      {detailsError ? (
        <p className="form-error">Customer details could not load: {detailsError.message}</p>
      ) : (
        <CustomerDetailsPanel accountId={accountId} details={details} />
      )}

      <h2 className="admin-section-title">Campers</h2>
      {kids.length ? (
        kids.map((kid) => {
          const camper = camperById.get(kid.id);
          const medication = camper?.requires_medication
            ? [camper.medication_name, camper.medication_dosage, camper.medication_frequency, camper.medication_instructions]
                .filter(Boolean)
                .join(" · ")
            : camper
              ? "None"
              : "—";
          const details: [string, string][] = camper
            ? [
                ["Age group", ageGroupLabel(camper.age_group)],
                ["Birth date", kid.birth_date ?? "—"],
                ["Gender", camper.gender ?? kid.gender ?? "—"],
                ["Grade completed", camper.grade_completed ?? "—"],
                ["Completed a school year", yesNo(camper.completed_school_year)],
                ["Potty trained", yesNo(camper.potty_trained)],
                ["Allergies", camper.allergies ?? "—"],
                ["Medication", medication],
                ["Physician", [camper.physician_name, camper.physician_phone].filter(Boolean).join(" · ") || "—"],
                ["Medical notes", camper.medical_notes ?? "—"],
                ["Emergency contact", `${camper.emergency_name}${camper.emergency_relationship ? ` (${camper.emergency_relationship})` : ""} · ${camper.emergency_phone}`],
                ["Authorized pickups", camper.authorized_pickups ?? "—"],
                ["Friend requests", camper.friend_requests ?? "—"],
                ["Behavioral notes", camper.behavioral_notes ?? "—"],
                ["Photo permission", camper.photo_permission ? "Allow" : "Do not allow"],
              ]
            : [
                ["Birth date", kid.birth_date ?? "—"],
                ["Gender", kid.gender ?? "—"],
              ];
          return (
            <article className="customer-camper" key={kid.id}>
              <h3>
                {kid.first_name} {kid.last_name}
                {camper ? <span>Camper</span> : null}
              </h3>
              <dl>
                {details.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </article>
          );
        })
      ) : (
        <p className="admin-empty">No campers or participants on this account yet.</p>
      )}

      <h2 className="admin-section-title">Classes taken</h2>
      <article className="customer-camper">
        <dl>
          <div>
            <dt>First enrolled</dt>
            <dd>{day(enrollmentDates[0] ?? null)}</dd>
          </div>
          <div>
            <dt>Last enrolled</dt>
            <dd>{day(enrollmentDates.at(-1) ?? null)}</dd>
          </div>
          <div>
            <dt>Tuition paid</dt>
            <dd>{money(tuition)}</dd>
          </div>
        </dl>
        {classes.length ? (
          <div className="admin-table class-history-table">
            <div className="admin-table-head">
              <span>Program</span>
              <span>Person</span>
              <span>Type</span>
              <span>Dates</span>
              <span>Status</span>
              <span>Price</span>
            </div>
            {classes.map((entry) => (
              <div className="admin-table-row" key={entry.key}>
                <strong>{entry.title}</strong>
                <span>{entry.person}</span>
                <span>{entry.kind}</span>
                <span>
                  {entry.starts_on ? `${day(entry.starts_on)}${entry.ends_on && entry.ends_on !== entry.starts_on ? ` – ${day(entry.ends_on)}` : ""}` : (entry.session ?? "—")}
                  {entry.starts_on && entry.session ? <small className="admin-row-note">{entry.session}</small> : null}
                </span>
                <span className="class-history-status">{entry.status}</span>
                <span>{entry.price_cents === null ? "—" : money(entry.price_cents)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="admin-empty">No classes or camp weeks yet.</p>
        )}
      </article>

      <h2 className="admin-section-title">Donations</h2>
      <article className="customer-camper">
        <dl>
          <div>
            <dt>Total given</dt>
            <dd>{money(donated)}</dd>
          </div>
          <div>
            <dt>Number of donations</dt>
            <dd>{donationCount}</dd>
          </div>
          <div>
            <dt>Last donation</dt>
            <dd>{lastDonation}</dd>
          </div>
        </dl>
      </article>

      <div id="account-flag">
        {accountError ? (
          <p className="form-error">The account flag and notes could not load: {accountError.message}</p>
        ) : account ? (
          <AccountFlagPanel account={account} supabase={supabase} />
        ) : null}
      </div>
    </main>
  );
}

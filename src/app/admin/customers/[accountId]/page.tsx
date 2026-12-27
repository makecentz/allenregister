import {
  ArrowLeft,
  Wallet,
  Mail,
  Phone,
  BadgeCheck,
  GraduationCap,
  HandHeart,
  MapPin,
  UsersRound,
  MailCheck,
  TentTree,
  Palette,
} from "lucide-react";
import { mural } from "@/components/portal/overview-art";
import { Initials } from "@/components/portal/portal-ui";
import { dollars } from "@/lib/portal-overview";
import { can } from "@/lib/permissions";
import { ProfilePanels } from "./profile-panels";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { CamperProfileRow } from "@/lib/camp";
import { loadCamperDocuments } from "@/lib/camper-documents";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";
import type { CustomerAccount } from "@/lib/account-hold";
import {
  classHistory,
  memberStanding,
  type MembershipRecord,
  type OldProgram,
  type RegistrationRecord,
} from "@/lib/customer-history";
import { AccountFlagPanel } from "./account-flag-panel";
import { CamperPanel, type HouseholdMember } from "./camper-panel";
import { CustomerDetailsPanel, DETAIL_COLUMNS, type CustomerDetails } from "./customer-details-panel";

export const instant = false;

type CamperForm = CamperProfileRow & { medications: string | null; updated_at: string };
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
const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
const day = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(
        new Date(`${value}T00:00:00Z`),
      )
    : "—";
// The calendar date at the Center, as YYYY-MM-DD.
const localDate = (value: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(value);

// A parent (household account): contact details, their campers with the
// details from the camp form, and everything they've registered for.
export default async function CustomerProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<{ message?: string; error?: string; camper?: string }>;
}) {
  const { accountId } = await params;
  const { message, error, camper: openCamper } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(accountId)) notFound();
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect(`/login?next=/admin/customers/${accountId}`);
  const access = await requirePagePermission(supabase, user.sub, "customers");

  const [{ data: profile }, { data: accountRows, error: accountError }] = await Promise.all([
    supabase.from("profiles").select("id,full_name,created_at").eq("id", accountId).maybeSingle(),
    supabase.rpc("find_customer_accounts", { p_account_id: accountId }),
  ]);
  const account = ((accountRows ?? []) as CustomerAccount[])[0];
  // Someone who signed up but never opened their account page has no profile yet.
  if (!profile && !account) notFound();
  const [
    { data: participants, error: participantsError },
    { data: camperProfiles, error: formsError },
    { data: registrations, error: registrationError },
    { data: importedRow, error: importedError },
    { data: detailsRow, error: detailsError },
    { data: oldProgramRows, error: oldProgramError },
    { data: membershipRows, error: membershipError },
    { data: donationRows, error: donationError },
    credit,
  ] = await Promise.all([
    supabase
      .from("participants")
      .select("id,first_name,last_name,birth_date,gender,is_account_holder")
      .eq("account_id", accountId)
      .order("first_name"),
    supabase
      .from("camper_profiles")
      .select("*")
      .eq("account_id", accountId)
      .order("updated_at", { ascending: false }),
    supabase
      .from("registrations")
      .select(
        "id,participant_id,status,price_cents,aftercare,created_at,catalog_items(title,item_type,starts_on,ends_on,image_path)",
      )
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
    can(access, "account_credit") ? supabase.rpc("account_credit_summary", { p_account_id: accountId }) : null,
  ]);
  const kids = (participants ?? []) as HouseholdMember[];
  const camperById = new Map(
    ((camperProfiles ?? []) as CamperForm[]).map((entry) => [entry.participant_id, entry]),
  );
  const latest = ((camperProfiles ?? []) as CamperForm[])[0];
  const imported = importedRow as ImportedAccount | null;
  const details = detailsRow as CustomerDetails | null;
  const contactPhone = account?.phone || details?.phone || latest?.guardian_phone;
  const contactEmail = latest?.guardian_email || account?.email;
  const documentsByCamper = await loadCamperDocuments(
    supabase,
    kids.map((kid) => kid.id),
  );
  const guardian = {
    name: latest?.guardian_name || profile?.full_name || account?.full_name || "",
    phone: latest?.guardian_phone || account?.phone || "",
    email: latest?.guardian_email || account?.email || "",
  };
  const registrationRows = (registrations ?? []) as unknown as RegistrationRecord[];
  const today = localDate(new Date());
  const historyError =
    registrationError ?? importedError ?? oldProgramError ?? membershipError ?? donationError;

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
    registrationRows
      .filter((entry) => entry.status === "confirmed")
      .reduce((sum, entry) => sum + entry.price_cents, 0);

  const donations = (donationRows ?? []) as { amount_cents: number; created_at: string }[];
  const donationCount = (imported?.donation_count ?? 0) + donations.length;
  const donated =
    (imported?.donation_cents ?? 0) + donations.reduce((sum, entry) => sum + entry.amount_cents, 0);
  const lastDonation = donations[0]
    ? `${money(donations[0].amount_cents)} on ${day(localDate(new Date(donations[0].created_at)))}`
    : imported?.last_donation_cents
      ? `${money(imported.last_donation_cents)} on ${day(imported.last_donation_on)}`
      : "—";

  const name = profile?.full_name || account?.full_name || "Allens Lane customer";
  const since = details?.customer_since || (account?.created_at || profile?.created_at)?.slice(0, 10);
  const address = [details?.street, details?.city, [details?.state, details?.zip].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  const images = new Map(registrationRows.map((row) => [row.id, row.catalog_items?.image_path]));
  const balance = credit && !credit.error ? (credit.data?.[0]?.balance_cents ?? 0) : null;
  const warnings = historyError || accountError || detailsError || participantsError || formsError;
  const overviewStats = (
    <div className="ab-profile-stats">
      <article>
        <span>Tuition paid</span>
        <strong>{dollars(tuition)}</strong>
        <GraduationCap />
      </article>
      <article>
        <span>Donations</span>
        <strong>{dollars(donated)}</strong>
        <HandHeart />
      </article>
      {credit ? (
        <article>
          <span>Account credit</span>
          <strong>{balance == null ? "—" : dollars(Number(balance))}</strong>
          <Wallet />
        </article>
      ) : (
        <article>
          <span>Classes taken</span>
          <strong>{enrolled.length}</strong>
          <Palette />
        </article>
      )}
    </div>
  );
  const contact = (
    <div className="ab-details-list">
      <div>
        <MapPin />
        <div>
          <small>Home address</small>
          {address || "—"}
        </div>
      </div>
      <div>
        <Phone />
        <div>
          <small>Emergency contact</small>
          {details?.emergency_contact || "—"}
        </div>
      </div>
      <div>
        <UsersRound />
        <div>
          <small>Other adults in the household</small>
          {details?.other_adults || "—"}
        </div>
      </div>
      <div>
        <MailCheck />
        <div>
          <small>Do not contact</small>
          {detailsError ? "—" : details?.do_not_contact ? "Yes" : "No"}
        </div>
      </div>
    </div>
  );
  const records = classes.map((entry) => {
    const image = images.get(entry.key);
    return (
      <div className="ab-record" key={entry.key}>
        <div className="ab-course">
          {image ? (
            // Class uploads use the same storage URLs as the public catalog.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} loading="lazy" width={48} height={48} alt="" />
          ) : (
            <span className={entry.kind === "Camp" ? "camp" : "class"}>
              {entry.kind === "Camp" ? <TentTree /> : <Palette />}
            </span>
          )}
          <div>
            <b>{entry.title}</b>
            <small>
              {entry.kind} · {entry.starts_on ? day(entry.starts_on) : entry.session || "Date unavailable"}
              {entry.ends_on && entry.ends_on !== entry.starts_on ? " – " + day(entry.ends_on) : ""}
              {entry.starts_on && entry.session ? " · " + entry.session : ""}
            </small>
          </div>
        </div>
        <span>{entry.person}</span>
        <span className="ab-status" data-state={entry.status}>
          {entry.status}
        </span>
        <b>{entry.price_cents == null ? "—" : dollars(entry.price_cents)}</b>
      </div>
    );
  });

  return (
    <main className="admin-page customer-profile">
      <header className="admin-header">
        <div className="ab-profile-heading">
          <Link className="button" href="/admin/customers" aria-label="Back to customers">
            <ArrowLeft size={21} />
          </Link>
          <h1>Customer profile</h1>
        </div>
        <div>
          {credit && (
            <Link className="button" href={`/admin/account-credit?account=${accountId}`}>
              <Wallet size={18} />
              Account credit
            </Link>
          )}
          {!detailsError && (
            <a className="button button-primary" href="#edit-profile">
              Edit profile
            </a>
          )}
        </div>
      </header>
      {message && (
        <p className="success-message" role="status">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {warnings && <p className="form-error">Some profile data could not load. {warnings.message}</p>}
      {credit?.error && <p className="form-error">Account credit could not load.</p>}
      {account?.flagged_at && (
        <p className="form-error">
          This account is flagged to call the office. <a href="#account-flag">See the flag and notes</a>
        </p>
      )}
      {(details?.do_not_contact || details?.credit_hold) && (
        <p className="form-error">
          {[details.do_not_contact ? "Do not contact" : null, details.credit_hold ? "Credit hold" : null]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      <section className="ab-panel ab-identity">
        <Initials name={name} />
        <div className="ab-bio">
          <div>
            <h2>{name}</h2>
            {!membershipError && !importedError && (
              <span className="ab-status" data-state={standing.state}>
                {standing.state === "member" && <BadgeCheck size={16} />}
                {standing.state === "member"
                  ? "Member"
                  : standing.state === "past"
                    ? "Past member"
                    : "Not a member"}
              </span>
            )}
          </div>
          <p>
            {kids.some((k) => !k.is_account_holder) ? "Parent" : "Customer"}
            {since && " · Customer since " + day(since)}
          </p>
          <div className="ab-contacts">
            {contactEmail && (
              <a href={"mailto:" + contactEmail}>
                <Mail size={17} />
                {contactEmail}
              </a>
            )}
            {contactPhone && (
              <a href={"tel:" + contactPhone}>
                <Phone size={16} />
                {contactPhone}
              </a>
            )}
          </div>
        </div>
        <div className="ab-pass">
          {mural}
          <small>
            <BadgeCheck size={17} />
            Allens Lane Art Center
          </small>
          <strong>
            {membershipError || importedError
              ? "Membership unavailable"
              : standing.plan || "No active membership"}
          </strong>
          {standing.until && (
            <span>
              {standing.state === "member" ? "Valid through " : "Ended "}
              {day(standing.until)}
            </span>
          )}
        </div>
      </section>
      <ProfilePanels
        key={openCamper || "main"}
        openCamper={openCamper}
        stats={overviewStats}
        contact={contact}
        enrolled={enrolled.length}
        records={records}
        first={day(enrollmentDates[0] ?? null)}
        last={day(enrollmentDates.at(-1) ?? null)}
        family={kids.map((kid) => {
          const form = camperById.get(kid.id);
          return {
            id: kid.id,
            name: `${kid.first_name} ${kid.last_name}`,
            born: kid.birth_date ? day(kid.birth_date) : null,
            status: kid.is_account_holder
              ? "Account holder"
              : formsError
                ? "Unavailable"
                : form
                  ? "Form on file"
                  : "No form yet",
            panel: (
              <CamperPanel
                accountId={accountId}
                kid={kid}
                guardian={guardian}
                documents={documentsByCamper.get(kid.id) ?? []}
                form={form ?? null}
                open={true}
              />
            ),
          };
        })}
        details={
          <>
            {detailsError ? (
              <p className="form-error">Customer details could not load: {detailsError.message}</p>
            ) : (
              <CustomerDetailsPanel accountId={accountId} details={details} />
            )}
          </>
        }
        donations={
          <>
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
          </>
        }
        flags={
          <>
            {accountError ? (
              <p className="form-error">The account flag and notes could not load: {accountError.message}</p>
            ) : account ? (
              <AccountFlagPanel account={account} supabase={supabase} />
            ) : (
              <p>No account record is available.</p>
            )}
          </>
        }
      />
    </main>
  );
}

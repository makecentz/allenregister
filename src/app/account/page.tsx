import Link from "next/link";
import { formatEventWhen } from "@/lib/event-times";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { beginRegistrationCheckout } from "@/app/checkout/actions";
import { SiteFrame } from "@/components/site-frame";
import {
  applyForScholarship,
  saveParticipant,
  saveProfile,
  withdrawScholarship,
  emailMyTickets,
} from "@/app/account/actions";
import {
  AccountCreditField,
  PaymentOptionField,
  PromoCodeField,
} from "@/components/checkout-fields";
import {
  INCOME_RANGES,
  REQUESTED_PERCENTS,
  todayIsoDate,
} from "@/lib/scholarships";
import { withdrawFromWaitlist } from "@/app/waitlist/actions";
import { isMembershipActive } from "@/lib/membership-status";
import { todayIso } from "@/lib/participant-validation";
import { CREDIT_KIND_LABELS, accountCreditSummary } from "@/lib/account-credit";

export const instant = false;

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  await connection();
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login");
  const name =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : "";
  let { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.sub)
    .maybeSingle();
  if (!profile) {
    const { data: createdProfile } = await supabase
      .from("profiles")
      .insert({ id: user.sub, full_name: name })
      .select("full_name")
      .single();
    profile = createdProfile;
  }
  const displayName = profile?.full_name || user.email || "Allens Lane member";
  const { data: staffRole } = await supabase
    .from("staff_roles")
    .select("role")
    .eq("user_id", user.sub)
    .maybeSingle();

  const { data: registrations } = await supabase
    .from("registrations")
    .select("id,status,price_cents,created_at,catalog_items(title,item_type)")
    .eq("account_id", user.sub)
    .order("created_at", { ascending: false });
  const { data: orders } = await supabase
    .from("orders")
    .select(
      "id,status,subtotal_cents,created_at,order_items(title,quantity,item_type)",
    )
    .eq("account_id", user.sub)
    .order("created_at", { ascending: false });
  const { data: membershipRecords } = await supabase
    .from("memberships")
    .select("id,status,starts_at,expires_at,catalog_items(title)")
    .eq("account_id", user.sub)
    .order("expires_at", { ascending: false });
  const { data: tickets } = await supabase
    .from("tickets")
    .select(
      "id,ticket_code,status,ticket_types(name,catalog_sessions(starts_at,doors_open_at,ends_at,location,catalog_items(title))),ticket_orders!inner(account_id)",
    )
    .eq("ticket_orders.account_id", user.sub)
    .in("status", ["issued", "checked_in"])
    .order("created_at", { ascending: false });
  const { data: participants } = await supabase
    .from("participants")
    .select("id,first_name,last_name,birth_date")
    .eq("account_id", user.sub)
    .order("first_name");
  const { data: donations } = await supabase
    .from("donations")
    .select("id,status,amount_cents,created_at,donation_funds(name)")
    .eq("account_id", user.sub)
    .order("created_at", { ascending: false });
  const { data: giftCertificates } = await supabase
    .from("gift_certificates")
    .select("id,recipient_name,code,balance_cents,status,created_at")
    .eq("purchaser_id", user.sub)
    .order("created_at", { ascending: false });
  const { data: waitlistEntries } = await supabase
    .from("waitlist_entries")
    .select(
      "id,status,created_at,catalog_item_id,catalog_items(title,item_type),participants(id,first_name,last_name)",
    )
    .eq("account_id", user.sub)
    .in("status", ["waiting", "offered"])
    .order("created_at", { ascending: true });
  const { data: scholarships } = await supabase
    .from("scholarships")
    .select(
      "id,status,requested_percent,award_percent,award_budget_cents,used_cents,valid_until,program_interest,income_range,staff_note,created_at",
    )
    .eq("account_id", user.sub)
    .order("created_at", { ascending: false });
  const { data: paymentPlans } = await supabase
    .from("payment_plans")
    .select(
      "id,status,total_cents,installment_count,installment_cents,paid_count,paid_cents,next_payment_at,created_at,registrations(catalog_items(title))",
    )
    .eq("account_id", user.sub)
    .in("status", ["active", "past_due", "completed"])
    .order("created_at", { ascending: false });
  const [credit, { data: creditEntries }] = await Promise.all([
    accountCreditSummary(supabase, user.sub),
    supabase
      .from("account_credit_entries")
      .select("id,amount_cents,kind,note,created_at,source:registrations!account_credit_entries_source_registration_id_fkey(catalog_items(title))")
      .eq("account_id", user.sub)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const money = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  });
  const shortDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });
  const today = todayIsoDate();
  const hasPendingScholarship = (scholarships ?? []).some(
    (scholarship) => scholarship.status === "submitted",
  );
  const memberships = (membershipRecords ?? []).map((membership) => ({
    ...membership,
    isActive: isMembershipActive(membership.status, membership.expires_at),
  }));
  const activeMemberships = memberships.filter((membership) => membership.isActive);
  return (
    <SiteFrame>
      <main className="account-page">
        <Link href="/">← Back to home</Link>
        <p className="eyebrow">My Allens Lane</p>
        <h1>Welcome, {displayName}</h1>
        <p className="account-lead">
          Your registrations, purchases, memberships, and giving history will
          appear here.
        </p>
        {message ? <p className="success-message">{message}</p> : null}
        {error ? <p className="form-error">{error}</p> : null}
        {staffRole ? (
          <section className="staff-access">
            <p className="eyebrow">Staff access</p>
            <h2>Manage Allens Lane</h2>
            <p>
              {staffRole.role === "super_admin"
                ? "You are the super user. You can use every part of the staff portal and choose what other admins can do."
                : "You are an admin. The staff dashboard shows the parts of the portal you have permission to use."}
            </p>
            <div>
              <Link className="button button-primary" href="/admin">
                Open staff dashboard
              </Link>
              {staffRole.role === "super_admin" ? <Link href="/admin/staff">Admins &amp; permissions</Link> : null}
            </div>
          </section>
        ) : null}
        <div className="account-grid">
          <section>
            <h2>Upcoming experiences</h2>
            {registrations?.length ? (
              <div className="registration-list">
                {registrations.map((registration) => (
                  <div className="registration-entry" key={registration.id}>
                    <strong>
                      {(registration.catalog_items as { title?: string } | null)
                        ?.title ?? "Allens Lane experience"}
                    </strong>
                    <br />
                    <span className="registration-status">
                      {registration.status.replace("_", " ")}
                    </span>
                    {registration.status === "draft" ? (
                      <form action={beginRegistrationCheckout}>
                        <input
                          type="hidden"
                          name="registrationId"
                          value={registration.id}
                        />
                        <PromoCodeField />
                        <label className="gift-code-field">
                          Gift certificate code <span>(optional)</span>
                          <input
                            autoCapitalize="characters"
                            name="giftCertificateCode"
                            placeholder="ALAC-XXXX"
                          />
                        </label>
                        <AccountCreditField availableCents={credit.availableCents} />
                        <PaymentOptionField
                          priceCents={registration.price_cents}
                        />
                        <button className="button button-primary">
                          Pay tuition
                        </button>
                      </form>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <>
                <p>
                  You do not have any upcoming classes or camp registrations
                  yet.
                </p>
                <Link className="button button-primary" href="/classes">
                  Browse classes
                </Link>
              </>
            )}
          </section>
          <section>
            <h2>Profile</h2>
            <dl>
              <dt>Email</dt>
              <dd>{user.email}</dd>
              <dt>Membership</dt>
              <dd>
                {activeMemberships.length
                  ? activeMemberships
                      .map(
                        (membership) =>
                          (membership.catalog_items as { title?: string } | null)
                            ?.title ?? "Allens Lane membership",
                      )
                      .join(", ")
                  : "Not yet enrolled"}
              </dd>
            </dl>
            <form className="profile-form" action={saveProfile}>
              <label>
                Full name
                <input
                  defaultValue={profile?.full_name || name}
                  maxLength={120}
                  name="fullName"
                  required
                />
              </label>
              <button className="button">Save profile</button>
            </form>
            <Link href="/memberships">
              {activeMemberships.length
                ? "Explore another membership"
                : "Explore memberships"}
            </Link>
          </section>
        </div>
        <section className="account-purchases">
          <p className="eyebrow">Household</p>
          <h2>Participants</h2>
          <div className="participant-list">
            {participants?.map((participant) => (
              <form action={saveParticipant} key={participant.id}>
                <input
                  name="participantId"
                  type="hidden"
                  value={participant.id}
                />
                <label>
                  First name
                  <input
                    defaultValue={participant.first_name}
                    name="firstName"
                    required
                  />
                </label>
                <label>
                  Last name
                  <input
                    defaultValue={participant.last_name}
                    name="lastName"
                    required
                  />
                </label>
                <label>
                  Date of birth
                  <input
                    defaultValue={participant.birth_date ?? ""}
                    max={todayIso()}
                    min="1900-01-01"
                    name="birthDate"
                    required
                    type="date"
                  />
                </label>
                <button className="button">Save changes</button>
              </form>
            ))}
          </div>
          <form className="participant-add" action={saveParticipant}>
            <p className="eyebrow">Add participant</p>
            <label>
              First name
              <input autoComplete="off" maxLength={100} name="firstName" required />
            </label>
            <label>
              Last name
              <input autoComplete="off" maxLength={100} name="lastName" required />
            </label>
            <label>
              Date of birth
              <input max={todayIso()} min="1900-01-01" name="birthDate" required type="date" />
            </label>
            <button className="button button-primary">Add participant</button>
          </form>
        </section>
        <section className="account-purchases">
          <p className="eyebrow">Membership</p>
          <h2>Your membership</h2>
          {memberships.length ? (
            <div className="registration-list">
              {memberships.map((membership) => {
                const plan = membership.catalog_items as {
                  title?: string;
                } | null;
                return (
                  <div className="registration-entry" key={membership.id}>
                    <strong>{plan?.title ?? "Allens Lane membership"}</strong>
                    <br />
                    <span className="registration-status">
                      {membership.isActive ? "active" : "expired"} · ends{" "}
                      {new Intl.DateTimeFormat("en-US", {
                        dateStyle: "medium",
                      }).format(new Date(membership.expires_at))}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p>
              Your membership status will appear here after a membership
              purchase.
            </p>
          )}
        </section>
        <section className="account-purchases">
          <p className="eyebrow">Waitlists</p>
          <h2>Your place in line</h2>
          {waitlistEntries?.length ? (
            <div className="registration-list">
              {waitlistEntries.map((entry) => {
                const item = entry.catalog_items as {
                  title?: string;
                  item_type?: string;
                } | null;
                const participant = entry.participants as {
                  id?: string;
                  first_name?: string;
                  last_name?: string;
                } | null;
                return (
                  <div className="registration-entry" key={entry.id}>
                    <strong>{item?.title ?? "Allens Lane offering"}</strong>
                    <br />
                    <span>
                      {participant?.first_name} {participant?.last_name} ·{" "}
                      {entry.status === "offered" ? "space offered" : "waiting"}
                    </span>
                    <form action={withdrawFromWaitlist}>
                      <input name="entryId" type="hidden" value={entry.id} />
                      <button className="button">Leave waitlist</button>
                    </form>
                    {entry.status === "offered" && participant?.id ? (
                      <Link
                        className="button button-primary"
                        href={`/register/${entry.catalog_item_id}?waitlistEntry=${entry.id}`}
                      >
                        Register now
                      </Link>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p>You are not currently waiting for a class or camp space.</p>
          )}
        </section>
        <section className="account-purchases" id="tickets">
          <p className="eyebrow">Event tickets</p>
          <h2>Your ticket wallet</h2>
          {tickets?.length ? (
            <form action={emailMyTickets} className="wallet-resend">
              <p>Need your tickets in your inbox? We&apos;ll email every upcoming ticket to the address on your account.</p>
              <button className="button">Email my tickets</button>
            </form>
          ) : null}
          {tickets?.length ? (
            <div className="registration-list">
              {tickets.map((ticket) => {
                const type = ticket.ticket_types as unknown as {
                  name?: string;
                  catalog_sessions?: {
                    starts_at?: string;
                    doors_open_at?: string | null;
                    ends_at?: string | null;
                    catalog_items?: { title?: string } | null;
                  } | null;
                } | null;
                return (
                  <div className="registration-entry" key={ticket.id}>
                    <strong>
                      {type?.catalog_sessions?.catalog_items?.title ??
                        "Allens Lane event"}
                    </strong>
                    <br />
                    <span>{formatEventWhen(type?.catalog_sessions ?? {})}</span>
                    <br />
                    <span>
                      {type?.name ?? "Admission"} ·{" "}
                      {ticket.status.replace("_", " ")}
                    </span>
                    <br />
                    <Link
                      className="button"
                      href={`/account/tickets/${ticket.id}`}
                    >
                      Open ticket pass
                    </Link>
                  </div>
                );
              })}
            </div>
          ) : (
            <p>Your event tickets will appear here after purchase.</p>
          )}
        </section>
        <section className="account-purchases">
          <p className="eyebrow">Purchases & memberships</p>
          <h2>Order history</h2>
          {orders?.length ? (
            <div className="registration-list">
              {orders.map((order) => (
                <div className="registration-entry" key={order.id}>
                  <strong>
                    {(
                      order.order_items as
                        { title: string; quantity: number }[] | null
                    )
                      ?.map((item) => `${item.quantity} × ${item.title}`)
                      .join(", ") || "Allens Lane order"}
                  </strong>
                  <br />
                  <span className="registration-status">
                    {order.status.replace("_", " ")} · $
                    {(order.subtotal_cents / 100).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p>You have not placed an order yet.</p>
          )}
        </section>
        <section className="account-purchases" id="payment-plans">
          <p className="eyebrow">Payment plans</p>
          <h2>Your payment plans</h2>
          {paymentPlans?.length ? (
            <div className="registration-list">
              {paymentPlans.map((plan) => {
                const registration = plan.registrations as {
                  catalog_items?: { title?: string } | null;
                } | null;
                return (
                  <div className="registration-entry" key={plan.id}>
                    <strong>
                      {registration?.catalog_items?.title ??
                        "Allens Lane registration"}
                    </strong>
                    <br />
                    <span className="registration-status">
                      {plan.status === "past_due"
                        ? "payment needed"
                        : plan.status}{" "}
                      · {plan.paid_count} of {plan.installment_count} payments
                      made · {money.format(plan.paid_cents / 100)} of{" "}
                      {money.format(plan.total_cents / 100)}
                    </span>
                    <span className="plan-progress" aria-hidden="true">
                      <i
                        style={{
                          width: `${Math.min(100, Math.round((plan.paid_cents / plan.total_cents) * 100))}%`,
                        }}
                      />
                    </span>
                    {plan.next_payment_at && plan.status !== "completed" ? (
                      <span>
                        Next payment of about{" "}
                        {money.format(plan.installment_cents / 100)} on{" "}
                        {shortDate.format(new Date(plan.next_payment_at))}
                      </span>
                    ) : null}
                    {plan.status === "past_due" ? (
                      <p className="form-error">
                        Your last payment did not go through. Stripe will try
                        again automatically, or contact Allens Lane for help.
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p>
              Classes and camp sessions of $100 or more can be split into 2 or 3
              monthly payments at checkout.
            </p>
          )}
        </section>
        <section className="account-purchases" id="scholarships">
          <p className="eyebrow">Financial assistance</p>
          <h2>Scholarships</h2>
          {scholarships?.length ? (
            <div className="registration-list">
              {scholarships.map((scholarship) => {
                const remainingCents = Math.max(
                  0,
                  (scholarship.award_budget_cents ?? 0) -
                    scholarship.used_cents,
                );
                const expired =
                  scholarship.status === "approved" &&
                  !!scholarship.valid_until &&
                  scholarship.valid_until < today;
                return (
                  <div className="registration-entry" key={scholarship.id}>
                    <strong>
                      {scholarship.status === "approved"
                        ? `${scholarship.award_percent}% scholarship`
                        : `Application for ${scholarship.requested_percent}% assistance`}
                    </strong>
                    <br />
                    <span className="registration-status">
                      {scholarship.status === "submitted"
                        ? "under review"
                        : expired
                          ? "expired"
                          : scholarship.status}{" "}
                      · submitted{" "}
                      {shortDate.format(new Date(scholarship.created_at))}
                    </span>
                    {scholarship.status === "approved" && !expired ? (
                      <p>
                        {money.format(remainingCents / 100)} of{" "}
                        {money.format(
                          (scholarship.award_budget_cents ?? 0) / 100,
                        )}{" "}
                        remaining, valid through{" "}
                        {shortDate.format(
                          new Date(`${scholarship.valid_until}T12:00:00`),
                        )}
                        . It is applied automatically when you pay for a class
                        or camp.
                      </p>
                    ) : null}
                    {scholarship.staff_note &&
                    scholarship.status !== "submitted" ? (
                      <p>Note from Allens Lane: {scholarship.staff_note}</p>
                    ) : null}
                    {scholarship.status === "submitted" ? (
                      <form action={withdrawScholarship}>
                        <input
                          name="scholarshipId"
                          type="hidden"
                          value={scholarship.id}
                        />
                        <button className="button">Withdraw application</button>
                      </form>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p>
              Allens Lane offers need-based scholarships for classes and camp.
              Applications are private and reviewed by Allens Lane staff.
            </p>
          )}
          {!hasPendingScholarship ? (
            <form action={applyForScholarship} className="account-form">
              <h3>Apply for a scholarship</h3>
              <div className="account-form-grid">
                <label>
                  Who is this for?
                  <select name="participantId" defaultValue="">
                    <option value="">Our whole household</option>
                    {(participants ?? []).map((participant) => (
                      <option key={participant.id} value={participant.id}>
                        {participant.first_name} {participant.last_name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Class or camp of interest
                  <input
                    maxLength={200}
                    name="programInterest"
                    placeholder="e.g. Summer camp week 2"
                  />
                </label>
                <label>
                  Household size
                  <input
                    max={20}
                    min={1}
                    name="householdSize"
                    required
                    type="number"
                  />
                </label>
                <label>
                  Annual household income
                  <select name="incomeRange" required defaultValue="">
                    <option disabled value="">
                      Choose a range
                    </option>
                    {INCOME_RANGES.map((range) => (
                      <option key={range.value} value={range.value}>
                        {range.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Assistance requested
                  <select name="requestedPercent" required defaultValue="50">
                    {REQUESTED_PERCENTS.map((percent) => (
                      <option key={percent} value={percent}>
                        {percent}% of tuition
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Tell us a little about your request
                <textarea
                  maxLength={2000}
                  minLength={20}
                  name="reason"
                  required
                  rows={4}
                />
              </label>
              <button className="button button-primary">
                Submit application
              </button>
            </form>
          ) : null}
        </section>
        {creditEntries?.length ? (
        <section className="account-purchases" id="account-credit">
          <p className="eyebrow">Account credit</p>
          <h2>Household credit: {money.format(credit.balanceCents / 100)}</h2>
          <p>
            Credit from classes you could not use. It can pay for any class or
            camp for anyone in your household, a shop item or a membership.
            Tick “Use my account credit” at checkout.
          </p>
          <div className="registration-list">
              {creditEntries.map((entry) => {
                const source = (entry.source as { catalog_items?: { title?: string } | null } | null)
                  ?.catalog_items?.title;
                return (
                  <div className="registration-entry" key={entry.id}>
                    <strong>
                      {entry.amount_cents > 0 ? "+" : "−"}
                      {money.format(Math.abs(entry.amount_cents) / 100)}
                    </strong>{" "}
                    {CREDIT_KIND_LABELS[entry.kind] ?? entry.kind}
                    {source ? `: ${source}` : ""}
                    <br />
                    <span className="registration-status">
                      {shortDate.format(new Date(entry.created_at))}
                      {entry.note && entry.kind !== "checkout" ? ` · ${entry.note}` : ""}
                    </span>
                  </div>
                );
              })}
          </div>
        </section>
        ) : null}
        <section className="account-purchases">
          <p className="eyebrow">Gift certificates</p>
          <h2>Your gift certificates</h2>
          {giftCertificates?.length ? (
            <div className="registration-list">
              {giftCertificates.map((certificate) => (
                <div className="registration-entry" key={certificate.id}>
                  <strong>{certificate.recipient_name}</strong>
                  <br />
                  <span className="registration-status">
                    {certificate.status.replace("_", " ")} · $
                    {(certificate.balance_cents / 100).toFixed(2)} remaining
                  </span>
                  <br />
                  {certificate.status === "issued" ? (
                    <code>{certificate.code}</code>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p>
              Gift certificates you purchase will appear here after payment.
            </p>
          )}
        </section>
        <section className="account-purchases">
          <p className="eyebrow">Giving</p>
          <h2>Donation history</h2>
          {donations?.length ? (
            <div className="registration-list">
              {donations.map((donation) => (
                <div className="registration-entry" key={donation.id}>
                  <strong>
                    {(donation.donation_funds as { name?: string } | null)
                      ?.name ?? "General support"}
                  </strong>
                  <br />
                  <span className="registration-status">
                    {donation.status.replace("_", " ")} · $
                    {(donation.amount_cents / 100).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p>Your completed donations will appear here.</p>
          )}
        </section>
      </main>
    </SiteFrame>
  );
}

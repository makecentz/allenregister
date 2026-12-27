import Link from "next/link";
import { Mail } from "lucide-react";
import { beginRegistrationCheckout } from "@/app/checkout/actions";
import { saveParticipant, saveProfile, emailMyTickets } from "./actions";
import { AccountCreditField, PaymentOptionField, PromoCodeField } from "@/components/checkout-fields";
import { todayIso } from "@/lib/participant-validation";
import { withdrawFromWaitlist } from "@/app/waitlist/actions";
import { type AccountData } from "./account-data";
import { AccountSection, RegistrationInfo, TicketInfo, Unavailable, Status } from "./overview";
import { centerDay, displayDay } from "@/lib/portal-overview";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function Registrations({ data }: { data: AccountData }) {
  const { registrations, draftPrices, credit, unavailable } = data;
  return (
    <AccountSection
      title="Registrations"
      action={
        <Link className="button button-primary" href="/classes">
          Browse classes
        </Link>
      }
    >
      <div className="ab-panel">
        {unavailable.registrations ? (
          <Unavailable />
        ) : registrations.length ? (
          registrations.map((registration) => (
            <article className="my-entry" key={registration.id}>
              <div className="my-row">
                <RegistrationInfo row={registration} />
              </div>
              {registration.status === "draft" && (
                <form className="my-tuition" action={beginRegistrationCheckout}>
                  <input type="hidden" name="registrationId" value={registration.id} />
                  <PromoCodeField />
                  <label className="gift-code-field">
                    Gift certificate code <span>(optional)</span>
                    <input autoCapitalize="characters" name="giftCertificateCode" placeholder="ALAC-XXXX" />
                  </label>
                  <AccountCreditField availableCents={credit.availableCents} />
                  {draftPrices.get(registration.id)?.memberPrice ? (
                    <p>Member price {money.format(draftPrices.get(registration.id)!.priceCents / 100)}</p>
                  ) : null}
                  <PaymentOptionField
                    priceCents={draftPrices.get(registration.id)?.priceCents ?? registration.price_cents}
                  />
                  <button className="button button-primary">Pay tuition</button>
                </form>
              )}
            </article>
          ))
        ) : (
          <p>
            No class or camp registrations yet.{" "}
            <Link className="ab-link" href="/camp">
              Explore summer camp
            </Link>
          </p>
        )}
      </div>
    </AccountSection>
  );
}

export function Household({ data }: { data: AccountData }) {
  const { fullName, email, activeMemberships, participants, unavailable } = data;
  return (
    <AccountSection title="Profile & family">
      <div className="my-family">
        <section className="ab-panel">
          <div className="ab-heading">
            <h2>My profile</h2>
          </div>
          <dl>
            <dt>Email</dt>
            <dd>{email}</dd>
            <dt>Membership</dt>
            <dd>
              {unavailable.memberships
                ? "Unavailable"
                : activeMemberships.length
                  ? activeMemberships.map((membership) => membership.title).join(", ")
                  : "Not yet enrolled"}
            </dd>
          </dl>
          <form className="profile-form" action={saveProfile}>
            <label>
              Full name
              <input defaultValue={fullName} maxLength={120} name="fullName" required />
            </label>
            <button className="button">Save profile</button>
          </form>

          <Link className="ab-link" href="/memberships">
            {activeMemberships.length ? "Explore another membership" : "Explore memberships"}
          </Link>
        </section>
        <section className="ab-panel">
          <div className="ab-heading">
            <h2>Participants</h2>
          </div>
          {!participants && <Unavailable />}
          <div className="my-people">
            {participants?.map((participant) => (
              <form className="my-person" action={saveParticipant} key={participant.id}>
                <input name="participantId" type="hidden" value={participant.id} />
                <label>
                  First name
                  <input defaultValue={participant.first_name} name="firstName" required />
                </label>
                <label>
                  Last name
                  <input defaultValue={participant.last_name} name="lastName" required />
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
          <form className="my-person" action={saveParticipant}>
            <h3>Add participant</h3>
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
      </div>
    </AccountSection>
  );
}

export function Waitlists({ data: { waitlistEntries } }: { data: AccountData }) {
  return (
    <AccountSection
      title="Waitlists"
      action={
        <Link href="/classes" className="button">
          Browse classes
        </Link>
      }
    >
      <div className="ab-panel">
        {!waitlistEntries ? (
          <Unavailable />
        ) : waitlistEntries.length ? (
          <div className="my-list">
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
                <div className="my-entry" key={entry.id}>
                  <strong>{item?.title ?? "Allens Lane offering"}</strong>
                  <br />
                  <span>
                    {participant?.first_name} {participant?.last_name} ·{" "}
                    {entry.status === "offered" ? "space offered" : "waiting"}
                  </span>
                  <div className="my-options">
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
                </div>
              );
            })}
          </div>
        ) : (
          <p>You are not currently waiting for a class or camp space.</p>
        )}
      </div>
    </AccountSection>
  );
}

export function Tickets({ data: { tickets, unavailable } }: { data: AccountData }) {
  return (
    <AccountSection
      title="Ticket wallet"
      action={
        <Link href="/events" className="button button-primary">
          Browse events
        </Link>
      }
    >
      <div className="ab-panel">
        {unavailable.tickets ? (
          <Unavailable />
        ) : !tickets.length ? (
          <p>Your event tickets will appear here after purchase.</p>
        ) : (
          <>
            <form action={emailMyTickets} className="my-resend">
              <p>Send all upcoming tickets to the email address on your account.</p>
              <button className="button">
                <Mail size={17} /> Email my tickets
              </button>
            </form>
            {tickets.map((ticket) => (
              <div className="my-row" key={ticket.id}>
                <TicketInfo row={ticket} />
                <Link className="button" href={"/account/tickets/" + ticket.id}>
                  Open ticket pass
                </Link>
              </div>
            ))}
          </>
        )}
      </div>
    </AccountSection>
  );
}

export function Memberships({ data: { memberships, unavailable } }: { data: AccountData }) {
  return (
    <AccountSection
      title="Membership"
      action={
        <Link href="/memberships" className="button button-primary">
          Explore memberships
        </Link>
      }
    >
      <div className="ab-panel">
        {unavailable.memberships ? (
          <Unavailable />
        ) : memberships.length ? (
          memberships.map((item) => (
            <div className="my-row" key={item.id}>
              <span className="my-label">
                <strong>{item.title}</strong>
                <small>
                  {item.isActive ? "Ends" : "Ended"}{" "}
                  {displayDay(centerDay(item.expires_at), { dateStyle: "medium" })}
                </small>
              </span>
              <Status state={item.isActive ? "active" : "expired"} />
            </div>
          ))
        ) : (
          <p>Your membership status will appear here after purchase.</p>
        )}
      </div>
    </AccountSection>
  );
}

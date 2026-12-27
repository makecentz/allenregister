import Link from "next/link";
import { CREDIT_KIND_LABELS } from "@/lib/account-credit";
import { scholarshipTypeLabel, todayIsoDate } from "@/lib/scholarships";
import { withdrawScholarship } from "./actions";
import type { AccountData } from "./account-data";
import { AccountSection, Unavailable } from "./overview";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const shortDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });

export function paymentViews(data: AccountData) {
  const { orders, paymentPlans, scholarships, creditEntries, credit, giftCertificates, donations } = data;
  const today = todayIsoDate();
  const hasPendingScholarship = scholarships?.some((item) => item.status === "submitted");
  return {
    "#orders": (
      <AccountSection
        title="Order history"
        action={
          <Link className="button" href="/shop">
            Visit shop
          </Link>
        }
      >
        <div className="ab-panel">
          {!orders ? (
            <Unavailable />
          ) : orders.length ? (
            <div className="my-list">
              {orders.map((order) => (
                <div className="my-entry" key={order.id}>
                  <strong>
                    {(order.order_items as { title: string; quantity: number }[] | null)
                      ?.map((item) => `${item.quantity} × ${item.title}`)
                      .join(", ") || "Allens Lane order"}
                  </strong>
                  <br />
                  <span className="my-caption">
                    {order.status.replace("_", " ")} · ${(order.subtotal_cents / 100).toFixed(2)} ·{" "}
                    {shortDate.format(new Date(order.created_at))}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p>You have not placed an order yet.</p>
          )}
        </div>
      </AccountSection>
    ),
    "#payment-plans": (
      <AccountSection title="Payment plans">
        <div className="ab-panel">
          {!paymentPlans ? (
            <Unavailable />
          ) : paymentPlans.length ? (
            <div className="my-list">
              {paymentPlans.map((plan) => {
                const registration = plan.registrations as {
                  catalog_items?: { title?: string } | null;
                } | null;
                return (
                  <div className="my-entry" key={plan.id}>
                    <strong>{registration?.catalog_items?.title ?? "Allens Lane registration"}</strong>
                    <br />
                    <span className="my-caption">
                      {plan.status === "past_due" ? "payment needed" : plan.status} · {plan.paid_count} of{" "}
                      {plan.installment_count} payments made · {money.format(plan.paid_cents / 100)} of{" "}
                      {money.format(plan.total_cents / 100)}
                    </span>
                    <span className="plan-progress" aria-hidden="true">
                      <i
                        style={{
                          width: `${Math.min(100, Math.round((plan.paid_cents / Math.max(plan.total_cents, 1)) * 100))}%`,
                        }}
                      />
                    </span>
                    {plan.next_payment_at && plan.status !== "completed" ? (
                      <span>
                        Next payment of about {money.format(plan.installment_cents / 100)} on{" "}
                        {shortDate.format(new Date(plan.next_payment_at))}
                      </span>
                    ) : null}
                    {plan.status === "past_due" ? (
                      <p className="form-error">
                        Your last payment did not go through. Stripe will try again automatically, or contact
                        Allens Lane for help.
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p>
              Classes and camp sessions of $100 or more can be split into 2 or 3 monthly payments at checkout.
            </p>
          )}
        </div>
      </AccountSection>
    ),
    "#scholarships": (
      <AccountSection title="Scholarships">
        <div className="ab-panel">
          {!scholarships ? (
            <Unavailable />
          ) : scholarships.length ? (
            <div className="my-list">
              {scholarships.map((scholarship) => {
                const remainingCents = Math.max(
                  0,
                  (scholarship.award_budget_cents ?? 0) - scholarship.used_cents,
                );
                const expired =
                  scholarship.status === "approved" &&
                  !!scholarship.valid_until &&
                  scholarship.valid_until < today;
                return (
                  <div className="my-entry" key={scholarship.id}>
                    <strong>
                      {scholarship.status === "approved"
                        ? scholarship.award_type === "credit"
                          ? `${money.format((scholarship.award_budget_cents ?? 0) / 100)} scholarship`
                          : `${scholarship.award_percent}% scholarship`
                        : scholarshipTypeLabel(scholarship.requested_percent) + " application"}
                      {scholarship.program_interest ? ` · ${scholarship.program_interest}` : ""}
                    </strong>
                    {Array.isArray(scholarship.students) && scholarship.students.length ? (
                      <>
                        <br />
                        <span>
                          For{" "}
                          {(scholarship.students as { first_name?: string }[])
                            .map((student) => student.first_name)
                            .join(", ")}
                        </span>
                      </>
                    ) : null}
                    <br />
                    <span className="my-caption">
                      {scholarship.status === "submitted"
                        ? "under review"
                        : expired
                          ? "expired"
                          : scholarship.status}{" "}
                      · submitted {shortDate.format(new Date(scholarship.created_at))}
                    </span>
                    {scholarship.status === "approved" && scholarship.award_type === "credit" ? (
                      <p>
                        {money.format((scholarship.award_budget_cents ?? 0) / 100)} was added to your
                        household credit
                        {scholarship.period_start && scholarship.period_end
                          ? ` for ${shortDate.format(new Date(`${scholarship.period_start}T12:00:00`))} – ${shortDate.format(new Date(`${scholarship.period_end}T12:00:00`))}`
                          : ""}
                        . Tick &ldquo;Use my account credit&rdquo; at checkout to use it.
                      </p>
                    ) : null}
                    {scholarship.status === "approved" && scholarship.award_type !== "credit" && !expired ? (
                      <p>
                        {money.format(remainingCents / 100)} of{" "}
                        {money.format((scholarship.award_budget_cents ?? 0) / 100)} remaining
                        {scholarship.valid_until
                          ? `, valid through ${shortDate.format(new Date(`${scholarship.valid_until}T12:00:00`))}`
                          : ""}
                        . It is applied automatically when you pay for a class or camp.
                      </p>
                    ) : null}
                    {scholarship.staff_note && scholarship.status !== "submitted" ? (
                      <p>
                        <strong>Note from Allens Lane</strong> {scholarship.staff_note}
                      </p>
                    ) : null}
                    {scholarship.status === "submitted" ? (
                      <form action={withdrawScholarship}>
                        <input name="scholarshipId" type="hidden" value={scholarship.id} />
                        <button className="button">Withdraw application</button>
                      </form>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p>
              Allens Lane offers need-based partial and full scholarships for camp and classes. Applications
              are private and reviewed by Allens Lane staff.
            </p>
          )}
          {scholarships && !hasPendingScholarship ? (
            <p>
              <Link className="button button-primary" href="/scholarships">
                Apply for a scholarship
              </Link>
            </p>
          ) : null}
        </div>
      </AccountSection>
    ),
    "#account-credit": (
      <AccountSection title="Account credit">
        <div className="ab-panel">
          {credit.unavailable ? (
            <Unavailable />
          ) : (
            <div className="my-credit">
              <span>
                Household balance <strong>{money.format(credit.balanceCents / 100)}</strong>
              </span>
              <span>
                Available to spend <strong>{money.format(credit.availableCents / 100)}</strong>
              </span>
            </div>
          )}
          <p>
            Choose “Use my account credit” at checkout for classes, camp, shop items or memberships. Credit
            held by an open checkout is included in your balance.
          </p>
          {!creditEntries ? (
            <Unavailable />
          ) : creditEntries.length ? (
            <div className="my-list">
              {creditEntries.map((entry) => {
                const source = (entry.source as { catalog_items?: { title?: string } | null } | null)
                  ?.catalog_items?.title;
                return (
                  <div className="my-entry" key={entry.id}>
                    <strong>
                      {entry.amount_cents > 0 ? "+" : "−"}
                      {money.format(Math.abs(entry.amount_cents) / 100)}
                    </strong>{" "}
                    {CREDIT_KIND_LABELS[entry.kind] ?? entry.kind}
                    {source ? ` · ${source}` : ""}
                    <br />
                    <span className="my-caption">
                      {shortDate.format(new Date(entry.created_at))}
                      {entry.note && entry.kind !== "checkout" ? ` · ${entry.note}` : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="my-caption">No credit activity yet.</p>
          )}
        </div>
      </AccountSection>
    ),
    "#gift-certificates": (
      <AccountSection
        title="Gift certificates"
        action={
          <Link className="button" href="/gift-certificates">
            Buy a gift certificate
          </Link>
        }
      >
        <div className="ab-panel">
          {!giftCertificates ? (
            <Unavailable />
          ) : giftCertificates.length ? (
            <div className="my-list">
              {giftCertificates.map((certificate) => (
                <div className="my-entry" key={certificate.id}>
                  <strong>{certificate.recipient_name}</strong>
                  <br />
                  <span className="my-caption">
                    {certificate.status.replace("_", " ")} · ${(certificate.balance_cents / 100).toFixed(2)}{" "}
                    remaining
                  </span>
                  <br />
                  {certificate.status === "issued" ? <code>{certificate.code}</code> : null}
                </div>
              ))}
            </div>
          ) : (
            <p>Gift certificates you purchase will appear here after payment.</p>
          )}
        </div>
      </AccountSection>
    ),
    "#donations": (
      <AccountSection
        title="Donation history"
        action={
          <Link className="button" href="/donate">
            Donate
          </Link>
        }
      >
        <div className="ab-panel">
          {!donations ? (
            <Unavailable />
          ) : donations.length ? (
            <div className="my-list">
              {donations.map((donation) => (
                <div className="my-entry" key={donation.id}>
                  <strong>
                    {(donation.donation_funds as { name?: string } | null)?.name ?? "General support"}
                  </strong>
                  <br />
                  <span className="my-caption">
                    {donation.status.replace("_", " ")} · ${(donation.amount_cents / 100).toFixed(2)} ·{" "}
                    {shortDate.format(new Date(donation.created_at))}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p>Your completed donations will appear here.</p>
          )}
        </div>
      </AccountSection>
    ),
  };
}

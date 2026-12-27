import type { CustomerTotals } from "@/lib/customer-totals";

const count = (value: number) => value.toLocaleString("en-US");
const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);

// Totals across every customer account, including people from the old system.
export function CustomerTotalsPanel({ totals }: { totals: CustomerTotals }) {
  return (
    <section className="dashboard-metrics" aria-label="Customer totals">
      <article>
        <span>Customers</span>
        <strong>{count(totals.accounts)}</strong>
        <small>
          {count(totals.imported)} from the old system · {count(totals.accounts - totals.imported)} signed up here
        </small>
      </article>
      <article>
        <span>Families with children</span>
        <strong>{count(totals.with_children)}</strong>
        <small>
          {count(totals.children)} children · {count(totals.camp_age_children)} are camp age (5–12)
        </small>
      </article>
      <article>
        <span>Current members</span>
        <strong>{count(totals.members)}</strong>
        <small>Accounts with a membership that hasn&apos;t expired, here or in the old system</small>
      </article>
      <article>
        <span>Past enrollments</span>
        <strong>{count(totals.past_camp + totals.past_class)}</strong>
        <small>
          Old system: {count(totals.past_camp)} camp · {count(totals.past_class)} class
          {totals.past_tuition_cents !== null && totals.past_donation_cents !== null
            ? ` · ${money(totals.past_tuition_cents)} tuition · ${money(totals.past_donation_cents)} giving`
            : ""}
        </small>
      </article>
    </section>
  );
}

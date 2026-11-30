import Link from "next/link";
import { redirect } from "next/navigation";
import { cancelPaymentPlan } from "@/app/admin/discount-actions";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const shortDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export default async function PaymentPlansPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/admin/payment-plans");
  const { data: role } = await supabase
    .from("staff_roles")
    .select("role")
    .eq("user_id", claims.claims.sub)
    .maybeSingle();
  if (!role) redirect("/admin");
  const { data: plans } = await supabase
    .from("payment_plans")
    .select(
      "id,account_id,status,total_cents,installment_count,installment_cents,paid_count,paid_cents,next_payment_at,created_at,registrations(catalog_items(title),participants(first_name,last_name))",
    )
    .in("status", ["active", "past_due", "completed", "cancelled"])
    .order("created_at", { ascending: false });
  const rows = plans ?? [];
  const accountIds = [...new Set(rows.map((row) => row.account_id))];
  const { data: profiles } = accountIds.length
    ? await supabase.from("profiles").select("id,full_name").in("id", accountIds)
    : { data: [] };
  const open = rows.filter((row) => ["active", "past_due"].includes(row.status));
  const outstandingCents = open.reduce(
    (sum, row) => sum + (row.total_cents - row.paid_cents),
    0,
  );
  const pastDue = rows.filter((row) => row.status === "past_due").length;
  const isAdmin = role.role === "admin";

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Registration payments</p>
          <h1>Payment plans</h1>
        </div>
        <Link className="admin-home" href="/admin">
          Staff portal
        </Link>
      </header>
      <p className="admin-page-intro">
        {open.length} open plans with {money.format(outstandingCents / 100)}{" "}
        still to be collected.
        {pastDue
          ? ` ${pastDue} ${pastDue === 1 ? "plan has" : "plans have"} a missed payment; Stripe retries automatically and the family has been emailed.`
          : ""}
      </p>
      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
      <section className="admin-table">
        <div className="admin-table-head">
          <span>Registration</span>
          <span>Family</span>
          <span>Paid</span>
          <span>Next payment</span>
          <span>Status</span>
        </div>
        {rows.length ? (
          rows.map((plan) => {
            const registration = plan.registrations as {
              catalog_items?: { title?: string } | null;
              participants?: { first_name?: string; last_name?: string } | null;
            } | null;
            return (
              <div className="admin-table-row" key={plan.id}>
                <strong>
                  {registration?.catalog_items?.title ?? "Registration"}
                  <small className="admin-row-note">
                    {registration?.participants?.first_name}{" "}
                    {registration?.participants?.last_name}
                  </small>
                </strong>
                <span>
                  {profiles?.find((profile) => profile.id === plan.account_id)
                    ?.full_name || "—"}
                </span>
                <span>
                  {money.format(plan.paid_cents / 100)} of{" "}
                  {money.format(plan.total_cents / 100)}
                  <small className="admin-row-note">
                    {plan.paid_count} of {plan.installment_count} payments
                  </small>
                </span>
                <span>
                  {plan.next_payment_at &&
                  ["active", "past_due"].includes(plan.status)
                    ? `${shortDate.format(new Date(plan.next_payment_at))} · ${money.format(plan.installment_cents / 100)}`
                    : "—"}
                </span>
                <span>
                  <i
                    className={`status-dot ${plan.status === "active" || plan.status === "completed" ? "published" : "draft"}`}
                  />
                  {plan.status.replace("_", " ")}
                  {isAdmin && ["active", "past_due"].includes(plan.status) ? (
                    <form action={cancelPaymentPlan}>
                      <input name="paymentPlanId" type="hidden" value={plan.id} />
                      <button className="admin-home">Stop future payments</button>
                    </form>
                  ) : null}
                </span>
              </div>
            );
          })
        ) : (
          <p className="admin-empty">
            Payment plans appear here once a family chooses monthly payments at
            checkout.
          </p>
        )}
      </section>
    </main>
  );
}

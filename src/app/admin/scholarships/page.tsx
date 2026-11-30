import Link from "next/link";
import { redirect } from "next/navigation";
import { reviewScholarship } from "@/app/admin/discount-actions";
import {
  incomeRangeLabel,
  isoDateFromToday,
  todayIsoDate,
} from "@/lib/scholarships";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const shortDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

type Scholarship = {
  id: string;
  account_id: string;
  status: string;
  program_interest: string | null;
  household_size: number;
  income_range: string;
  requested_percent: number;
  reason: string;
  award_percent: number | null;
  award_budget_cents: number | null;
  used_cents: number;
  valid_until: string | null;
  staff_note: string | null;
  created_at: string;
  participants: { first_name?: string; last_name?: string } | null;
};

export default async function ScholarshipsPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/admin/scholarships");
  const { data: role } = await supabase
    .from("staff_roles")
    .select("role")
    .eq("user_id", claims.claims.sub)
    .maybeSingle();
  if (role?.role !== "admin")
    redirect("/admin?error=Scholarship+reviews+are+limited+to+administrators.");
  const { data } = await supabase
    .from("scholarships")
    .select(
      "id,account_id,status,program_interest,household_size,income_range,requested_percent,reason,award_percent,award_budget_cents,used_cents,valid_until,staff_note,created_at,participants(first_name,last_name)",
    )
    .neq("status", "withdrawn")
    .order("created_at", { ascending: true });
  const scholarships = (data ?? []) as unknown as Scholarship[];
  const accountIds = [...new Set(scholarships.map((row) => row.account_id))];
  const { data: profiles } = accountIds.length
    ? await supabase.from("profiles").select("id,full_name").in("id", accountIds)
    : { data: [] };
  const familyName = (accountId: string) =>
    profiles?.find((profile) => profile.id === accountId)?.full_name ||
    "Allens Lane family";
  const pending = scholarships.filter((row) => row.status === "submitted");
  const reviewed = scholarships
    .filter((row) => row.status !== "submitted")
    .reverse();
  const today = todayIsoDate();
  const nextYear = isoDateFromToday(365);
  const awardedCents = reviewed
    .filter((row) => row.status === "approved")
    .reduce((sum, row) => sum + row.used_cents, 0);

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Financial assistance</p>
          <h1>Scholarships</h1>
        </div>
        <Link className="admin-home" href="/admin">
          Staff portal
        </Link>
      </header>
      <p className="admin-page-intro">
        Families apply from their account. Approved awards take a percentage
        off class and camp tuition automatically at checkout, up to the
        maximum you set. {money.format(awardedCents / 100)} in scholarships
        has been used so far.
      </p>
      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}

      <h2>Waiting for review ({pending.length})</h2>
      {pending.length ? (
        pending.map((row) => (
          <article className="admin-review" key={row.id}>
            <h2>{familyName(row.account_id)}</h2>
            <dl>
              <dt>Submitted</dt>
              <dd>{shortDate.format(new Date(row.created_at))}</dd>
              <dt>For</dt>
              <dd>
                {row.participants
                  ? `${row.participants.first_name} ${row.participants.last_name}`
                  : "Whole household"}
              </dd>
              <dt>Program</dt>
              <dd>{row.program_interest || "Not specified"}</dd>
              <dt>Household</dt>
              <dd>
                {row.household_size} people · {incomeRangeLabel(row.income_range)}
              </dd>
              <dt>Requested</dt>
              <dd>{row.requested_percent}% of tuition</dd>
            </dl>
            <blockquote>{row.reason}</blockquote>
            <div className="admin-review-actions">
              <form action={reviewScholarship}>
                <input name="scholarshipId" type="hidden" value={row.id} />
                <input name="decision" type="hidden" value="approve" />
                <label>
                  Percent off tuition
                  <input
                    defaultValue={row.requested_percent}
                    max={100}
                    min={1}
                    name="awardPercent"
                    required
                    type="number"
                  />
                </label>
                <label>
                  Maximum award (USD)
                  <input
                    defaultValue="500"
                    inputMode="decimal"
                    name="awardBudget"
                    required
                  />
                </label>
                <label>
                  Valid through
                  <input
                    defaultValue={nextYear}
                    min={today}
                    name="validUntil"
                    required
                    type="date"
                  />
                </label>
                <label>
                  Note to the family (optional)
                  <textarea name="staffNote" rows={2} />
                </label>
                <button className="button button-primary">Approve</button>
              </form>
              <form action={reviewScholarship}>
                <input name="scholarshipId" type="hidden" value={row.id} />
                <input name="decision" type="hidden" value="decline" />
                <label>
                  Note to the family (optional)
                  <textarea name="staffNote" rows={4} />
                </label>
                <button className="button">Decline</button>
              </form>
            </div>
          </article>
        ))
      ) : (
        <p className="admin-empty">No applications are waiting for review.</p>
      )}

      <section className="admin-table">
        <div className="admin-table-head">
          <span>Family</span>
          <span>Award</span>
          <span>Used</span>
          <span>Valid through</span>
          <span>Status</span>
        </div>
        {reviewed.length ? (
          reviewed.map((row) => {
            const ended = Boolean(row.valid_until && row.valid_until < today);
            return (
              <div className="admin-table-row" key={row.id}>
                <strong>{familyName(row.account_id)}</strong>
                <span>
                  {row.status === "approved"
                    ? `${row.award_percent}% up to ${money.format((row.award_budget_cents ?? 0) / 100)}`
                    : "—"}
                </span>
                <span>
                  {row.status === "approved"
                    ? money.format(row.used_cents / 100)
                    : "—"}
                </span>
                <span>
                  {row.valid_until
                    ? shortDate.format(new Date(`${row.valid_until}T12:00:00`))
                    : "—"}
                </span>
                <span>
                  {row.status === "approved" && ended ? "ended" : row.status}
                  {row.status === "approved" && !ended ? (
                    <form action={reviewScholarship}>
                      <input name="scholarshipId" type="hidden" value={row.id} />
                      <input name="decision" type="hidden" value="end" />
                      <button className="admin-home">End award</button>
                    </form>
                  ) : null}
                </span>
              </div>
            );
          })
        ) : (
          <p className="admin-empty">Reviewed applications will appear here.</p>
        )}
      </section>
    </main>
  );
}

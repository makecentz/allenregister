import Link from "next/link";
import { redirect } from "next/navigation";
import { reviewScholarship } from "@/app/admin/discount-actions";
import {
  incomeRangeLabel,
  proofOfIncomeLabel,
  scholarshipTypeLabel,
  todayIsoDate,
} from "@/lib/scholarships";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";

export const instant = false;

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const shortDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

type Student = {
  participant_id?: string;
  first_name?: string;
  last_name?: string;
  birth_date?: string;
};

type Scholarship = {
  id: string;
  account_id: string;
  status: string;
  program_interest: string | null;
  household_size: number;
  income_range: string;
  annual_income_cents: number | null;
  requested_percent: number;
  reason: string;
  contact_email: string | null;
  guardian_names: string | null;
  guardian_phone: string | null;
  proof_of_income: string | null;
  circumstances: string | null;
  additional_notes: string | null;
  students: Student[] | null;
  award_type: string | null;
  award_percent: number | null;
  award_budget_cents: number | null;
  used_cents: number;
  valid_until: string | null;
  period_start: string | null;
  period_end: string | null;
  staff_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  participants: { first_name?: string; last_name?: string } | null;
};

function day(value: string | null | undefined) {
  return value ? shortDate.format(new Date(`${value}T12:00:00`)) : "—";
}

function ageOn(birthDate: string | undefined, today: string) {
  if (!birthDate) return null;
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

function studentNames(row: Scholarship) {
  const students = row.students ?? [];
  if (students.length)
    return students.map((s) => `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim()).join(", ");
  return row.participants
    ? `${row.participants.first_name} ${row.participants.last_name}`
    : "Whole household";
}

export default async function ScholarshipsPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/admin/scholarships");
  await requirePagePermission(supabase, claims.claims.sub, "scholarships");
  const { data } = await supabase
    .from("scholarships")
    .select(
      "id,account_id,status,program_interest,household_size,income_range,annual_income_cents,requested_percent,reason,contact_email,guardian_names,guardian_phone,proof_of_income,circumstances,additional_notes,students,award_type,award_percent,award_budget_cents,used_cents,valid_until,period_start,period_end,staff_note,reviewed_at,created_at,participants(first_name,last_name)",
    )
    .neq("status", "withdrawn")
    .order("created_at", { ascending: true });
  const scholarships = (data ?? []) as unknown as Scholarship[];
  const accountIds = [...new Set(scholarships.map((row) => row.account_id))];
  const { data: profiles } = accountIds.length
    ? await supabase.from("profiles").select("id,full_name").in("id", accountIds)
    : { data: [] };
  const familyName = (row: Scholarship) =>
    profiles?.find((profile) => profile.id === row.account_id)?.full_name ||
    row.guardian_names ||
    "Allens Lane family";
  const pending = scholarships.filter((row) => row.status === "submitted");
  const reviewed = scholarships
    .filter((row) => row.status !== "submitted")
    .sort((left, right) =>
      (right.reviewed_at ?? right.created_at).localeCompare(left.reviewed_at ?? left.created_at),
    );
  const today = todayIsoDate();
  const awardedCents = reviewed
    .filter((row) => row.status === "approved")
    .reduce(
      (sum, row) =>
        sum + (row.award_type === "credit" ? (row.award_budget_cents ?? 0) : row.used_cents),
      0,
    );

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
        Families apply on the public <Link href="/scholarships">scholarship page</Link>.
        The students on an application are added to the family&rsquo;s
        household straight away; the application waits here until you approve
        or decline it. Approving adds the award to the family&rsquo;s account
        credit, which they use at checkout. {money.format(awardedCents / 100)}{" "}
        in scholarships has been awarded so far.{" "}
        <Link href="/admin/reports/scholarships">Scholarship report</Link>
      </p>
      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}

      <h2>Waiting for review ({pending.length})</h2>
      {pending.length ? (
        pending.map((row) => (
          <article className="admin-review" key={row.id}>
            <h2>{familyName(row)}</h2>
            <dl>
              <dt>Submitted</dt>
              <dd>{shortDate.format(new Date(row.created_at))}</dd>
              <dt>Students</dt>
              <dd>
                {(row.students ?? []).length
                  ? (row.students ?? []).map((student, index) => {
                      const age = ageOn(student.birth_date, today);
                      return (
                        <span key={index}>
                          {index ? <br /> : null}
                          {student.first_name} {student.last_name} · born{" "}
                          {day(student.birth_date)}
                          {age !== null ? ` (age ${age})` : ""}
                        </span>
                      );
                    })
                  : studentNames(row)}
              </dd>
              <dt>Program</dt>
              <dd>{row.program_interest || "Not specified"}</dd>
              <dt>Requested</dt>
              <dd>{scholarshipTypeLabel(row.requested_percent)}</dd>
              {row.guardian_names ? (
                <>
                  <dt>Parent/guardian</dt>
                  <dd>{row.guardian_names}</dd>
                </>
              ) : null}
              {row.guardian_phone || row.contact_email ? (
                <>
                  <dt>Contact</dt>
                  <dd>
                    {row.guardian_phone ? (
                      <a href={`tel:${row.guardian_phone}`}>{row.guardian_phone}</a>
                    ) : null}
                    {row.guardian_phone && row.contact_email ? " · " : null}
                    {row.contact_email ? (
                      <a href={`mailto:${row.contact_email}`}>{row.contact_email}</a>
                    ) : null}
                  </dd>
                </>
              ) : null}
              <dt>Household</dt>
              <dd>
                {row.household_size} people ·{" "}
                {row.annual_income_cents !== null
                  ? `${money.format(row.annual_income_cents / 100)} a year`
                  : incomeRangeLabel(row.income_range)}
              </dd>
              {row.proof_of_income ? (
                <>
                  <dt>Proof of income</dt>
                  <dd>Will {proofOfIncomeLabel(row.proof_of_income).toLowerCase()}</dd>
                </>
              ) : null}
            </dl>
            <h3>{row.contact_email ? "Art interest statement" : "Reason"}</h3>
            <blockquote>{row.reason}</blockquote>
            {row.circumstances ? (
              <>
                <h3>Financial need or special circumstances</h3>
                <blockquote>{row.circumstances}</blockquote>
              </>
            ) : null}
            {row.additional_notes ? (
              <>
                <h3>Additional notes</h3>
                <blockquote>{row.additional_notes}</blockquote>
              </>
            ) : null}
            <div className="admin-review-actions">
              <form action={reviewScholarship}>
                <input name="scholarshipId" type="hidden" value={row.id} />
                <input name="decision" type="hidden" value="approve" />
                <label>
                  Award amount (USD), added as account credit
                  <input inputMode="decimal" name="awardAmount" placeholder="e.g. 450" required />
                </label>
                <label>
                  Award period starts (optional)
                  <input name="periodStart" type="date" />
                </label>
                <label>
                  Award period ends (optional)
                  <input name="periodEnd" type="date" />
                </label>
                <label>
                  Note to the family (optional)
                  <textarea maxLength={1000} name="staffNote" rows={2} />
                </label>
                <button className="button button-primary">Approve and add credit</button>
              </form>
              <form action={reviewScholarship}>
                <input name="scholarshipId" type="hidden" value={row.id} />
                <input name="decision" type="hidden" value="decline" />
                <label>
                  Note to the family (optional)
                  <textarea maxLength={1000} name="staffNote" rows={4} />
                </label>
                <button className="button">Decline</button>
              </form>
            </div>
          </article>
        ))
      ) : (
        <p className="admin-empty">No applications are waiting for review.</p>
      )}

      <h2>Reviewed</h2>
      <section className="admin-table">
        <div className="admin-table-head">
          <span>Family</span>
          <span>Students</span>
          <span>Award</span>
          <span>Period</span>
          <span>Status</span>
        </div>
        {reviewed.length ? (
          reviewed.map((row) => {
            const percentEnded =
              row.award_type === "percent" && Boolean(row.valid_until && row.valid_until < today);
            return (
              <div className="admin-table-row" key={row.id}>
                <strong>{familyName(row)}</strong>
                <span>{studentNames(row)}</span>
                <span>
                  {row.status !== "approved"
                    ? "—"
                    : row.award_type === "credit"
                      ? `${money.format((row.award_budget_cents ?? 0) / 100)} credit`
                      : `${row.award_percent}% up to ${money.format((row.award_budget_cents ?? 0) / 100)} (${money.format(row.used_cents / 100)} used)`}
                </span>
                <span>
                  {row.award_type === "percent"
                    ? `through ${day(row.valid_until)}`
                    : row.period_start || row.period_end
                      ? `${day(row.period_start)} – ${day(row.period_end)}`
                      : "—"}
                </span>
                <span>
                  {percentEnded ? "ended" : row.status}
                  {row.reviewed_at ? ` · ${shortDate.format(new Date(row.reviewed_at))}` : ""}
                  {row.status === "approved" && row.award_type === "percent" && !percentEnded ? (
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

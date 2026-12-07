import Link from "next/link";
import { redirect } from "next/navigation";
import { ReportPrintControls, ReportPrintHeader } from "@/components/report-print";
import { SCHOLARSHIP_PROGRAMS } from "@/lib/scholarships";
import {
  REPORT_DATE_FIELDS,
  REPORT_STATUSES,
  easternDay,
  loadScholarshipReport,
  parseReportFilters,
  summarizeReport,
} from "@/lib/scholarship-report";
import { requirePagePermission } from "@/lib/staff-access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const shortDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });
const monthName = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });

function day(value: string | null) {
  return value ? shortDate.format(new Date(`${value}T12:00:00`)) : "—";
}

function yearAgo() {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 1);
  return easternDay(date.toISOString());
}

export default async function ScholarshipReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/admin/reports/scholarships");
  await requirePagePermission(supabase, claims.claims.sub, "scholarships");

  // With no filters chosen, show awards reviewed in the last 12 months.
  const filters = parseReportFilters(
    Object.keys(params).length ? params : { from: yearAgo(), to: easternDay(new Date().toISOString()) },
  );
  const rows = await loadScholarshipReport(supabase, filters);
  const summary = summarizeReport(rows);

  return (
    <main className="admin-page printable-report">
      <ReportPrintHeader
        title="Scholarship report"
        details={[
          REPORT_DATE_FIELDS.find((field) => field.value === filters.dateField)?.label,
          `${filters.from ? day(filters.from) : "Any start date"} to ${filters.to ? day(filters.to) : "Any end date"}`,
          filters.status === "all" ? "All applications" : filters.status,
          filters.program ?? "All programs",
        ].filter(Boolean).join(" · ")}
      />
      <header className="admin-header">
        <div>
          <p className="eyebrow">Reports</p>
          <h1>Scholarships</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin/scholarships">
            Review applications
          </Link>
          <Link className="button" href="/admin/reports">Back to reports</Link>
        </div>
      </header>

      <form className="account-form scholarship-report-filters no-print" method="get">
        <div className="account-form-grid">
          <label>
            From
            <input defaultValue={filters.from ?? ""} name="from" type="date" />
          </label>
          <label>
            To
            <input defaultValue={filters.to ?? ""} name="to" type="date" />
          </label>
          <label>
            Dates are
            <select defaultValue={filters.dateField} name="dateField">
              {REPORT_DATE_FIELDS.map((field) => (
                <option key={field.value} value={field.value}>
                  {field.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select defaultValue={filters.status} name="status">
              {REPORT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status === "all" ? "All applications" : status === "submitted" ? "Waiting for review" : status[0].toUpperCase() + status.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Program
            <select defaultValue={filters.program ?? ""} name="program">
              <option value="">All programs</option>
              {SCHOLARSHIP_PROGRAMS.map((program) => (
                <option key={program} value={program}>
                  {program}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button className="button">Update report</button>
      </form>
      <ReportPrintControls />

      <section className="report-grid">
        <article>
          <span>Applications</span>
          <strong>{summary.applications}</strong>
        </article>
        <article>
          <span>Families awarded</span>
          <strong>{summary.families}</strong>
        </article>
        <article>
          <span>Students covered</span>
          <strong>{summary.students}</strong>
        </article>
        <article>
          <span>Total awarded</span>
          <strong>{money.format(summary.awardedCents / 100)}</strong>
        </article>
        <article>
          <span>Used at checkout</span>
          <strong>{money.format(summary.usedCents / 100)}</strong>
        </article>
        <article>
          <span>Not yet used</span>
          <strong>{money.format(summary.remainingCents / 100)}</strong>
        </article>
      </section>
      <p className="admin-page-intro">
        Awards are added to the family&rsquo;s account credit, which is pooled
        with any other credit they have, so &ldquo;used&rdquo; counts credit the
        family spent at checkout after the award, up to the award amount.
      </p>

      {summary.byMonth.length ? (
        <section className="report-section">
          <div className="report-heading">
            <h2>Awards by month</h2>
          </div>
          <div className="roster-table">
            <div className="roster-head">
              <span>Month</span>
              <span>Awards</span>
              <span>Amount</span>
            </div>
            {summary.byMonth.map(([month, entry]) => (
              <div className="roster-row" key={month}>
                <strong>{monthName.format(new Date(`${month}-15T12:00:00`))}</strong>
                <span>{entry.count}</span>
                <span>{money.format(entry.cents / 100)}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {summary.byProgram.length ? (
        <section className="report-section">
          <div className="report-heading">
            <h2>Awards by program</h2>
          </div>
          <div className="roster-table">
            <div className="roster-head">
              <span>Program</span>
              <span>Awards</span>
              <span>Amount</span>
            </div>
            {summary.byProgram.map(([program, entry]) => (
              <div className="roster-row" key={program}>
                <strong>{program}</strong>
                <span>{entry.count}</span>
                <span>{money.format(entry.cents / 100)}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="report-section">
        <div className="report-heading">
          <h2>Families and students</h2>
        </div>
        {rows.length ? (
          <div className="roster-table scholarship-report-table">
            <div className="roster-head">
              <span>Family</span>
              <span>Students</span>
              <span>Program</span>
              <span>Awarded / used</span>
              <span>Time frame</span>
            </div>
            {rows.map((row) => (
              <div className="roster-row" key={row.id}>
                <strong>
                  {row.family}
                  <br />
                  <small>
                    {row.status === "submitted" ? "waiting for review" : row.status}
                    {row.reviewed_at
                      ? ` · ${shortDate.format(new Date(row.reviewed_at))}`
                      : ` · applied ${shortDate.format(new Date(row.submitted_at))}`}
                  </small>
                </strong>
                <span>{row.students.join(", ") || "Whole household"}</span>
                <span>{row.program ?? "—"}</span>
                <span>
                  {row.status === "approved"
                    ? `${money.format(row.awarded_cents / 100)} / ${money.format(row.used_cents / 100)}`
                    : `requested ${row.requested_percent}%`}
                </span>
                <span>
                  {row.award_type === "percent"
                    ? `through ${day(row.valid_until)}`
                    : row.period_start || row.period_end
                      ? `${day(row.period_start)} – ${day(row.period_end)}`
                      : "—"}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="admin-empty">No scholarships match these filters.</p>
        )}
      </section>
    </main>
  );
}

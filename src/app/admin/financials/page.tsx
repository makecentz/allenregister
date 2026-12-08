import Link from "next/link";
import { redirect } from "next/navigation";
import { ReportPrintControls, ReportPrintHeader } from "@/components/report-print";
import { FINANCIAL_SOURCES, financialDate, financialPeriod, financialRows, type FinancialSource } from "@/lib/financials";
import { loadRevenueReport } from "@/lib/revenue-report";
import { requirePagePermission } from "@/lib/staff-access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const money = (cents: number) => currency.format(cents / 100);

export default async function FinancialsPage({ searchParams }: {
  searchParams: Promise<{ from?: string | string[]; to?: string | string[]; view?: string | string[] }>;
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login?next=/admin/financials");
  await requirePagePermission(supabase, data.claims.sub, "reports");

  const filters = await searchParams;
  const today = financialDate(new Date());
  const monthStart = today.slice(0, 8) + "01";
  const period = financialPeriod(filters.from ?? monthStart, filters.to ?? today);
  const detail = filters.view === "detail";
  const title = detail ? "Financial activity detail" : "Financial summary";
  const reportRows = period ? await loadRevenueReport(supabase).catch((error: unknown) => {
    console.error("Unable to load financial activity", error);
    return null;
  }) : null;
  const rows = period && reportRows ? financialRows(reportRows, period) : [];
  const sources = (Object.entries(FINANCIAL_SOURCES) as [FinancialSource, string][]).map(([source, label]) => {
    const entries = rows.filter((row) => row.source === source);
    return { source, label, cents: entries.reduce((sum, row) => sum + row.amount_cents, 0), hasAmount: entries.some((row) => row.amount_cents !== 0) };
  });
  const total = sources.reduce((sum, source) => sum + source.cents, 0);

  return (
    <main className="admin-page printable-report financials-page">
      <header className="admin-header">
        <div><p className="eyebrow">Allens Lane staff portal</p><h1>Financials</h1></div>
        <Link className="admin-home" href="/admin">Back to admin</Link>
      </header>
      <form className="financials-filters no-print" action="/admin/financials">
        <label>From<input type="date" name="from" required defaultValue={typeof filters.from === "string" ? filters.from : monthStart} /></label>
        <label>Through<input type="date" name="to" required defaultValue={typeof filters.to === "string" ? filters.to : today} /></label>
        <label>Report<select name="view" defaultValue={detail ? "detail" : "summary"}>
          <option value="summary">Financial summary</option><option value="detail">Activity detail</option>
        </select></label>
        <button className="button button-primary" type="submit">View report</button>
      </form>
      {!period && <p role="alert">Choose valid dates with the start on or before the end.</p>}
      {period && !reportRows && <p role="alert">Financial activity could not be loaded. Select View report to retry.</p>}
      {period && reportRows && <>
        <ReportPrintHeader title={title} details={`Record dates ${period.from} through ${period.to} · Eastern time`} />
        <ReportPrintControls />
        <h2 className="no-print">{title}</h2>
        <p>Amounts are based on confirmed registrations and paid order and donation records, grouped by the date the record was created. They may include demo activity. Refunds, processor fees, payouts, and bank reconciliation are outside this report.</p>
        <p><strong>Total recorded activity {money(total)}</strong> · {rows.length} records</p>
        <section className="report-grid" aria-label="Amounts by category">
          {sources.map(({ source, label, cents }) => <article key={source}><span>{label}</span><strong>{money(cents)}</strong></article>)}
        </section>
        {rows.length === 0 && <p>No financial activity in this date range.</p>}
        {detail && rows.length > 0 && <div className="financials-table">
          <table>
            <thead><tr><th scope="col">Record date</th><th scope="col">Description</th><th scope="col">Category</th><th scope="col">Status</th><th scope="col">Amount</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.source + row.id}>
              <td>{financialDate(row.created_at)}</td><td>{row.description}</td><td>{FINANCIAL_SOURCES[row.source as FinancialSource]}</td><td>{row.status}</td><td>{money(row.amount_cents)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
        <section className="report-section no-print" aria-labelledby="quickbooks-heading">
          <h2 id="quickbooks-heading">QuickBooks Online export</h2>
          <p>Download a journal-entry CSV to send to your accountant. Use exact names from the QuickBooks chart of accounts. Your accountant should reconcile these amounts against payments and review any demo activity before importing.</p>
          {sources.some((source) => source.hasAmount) ? (
            <form className="financials-export" action="/admin/financials/quickbooks" method="post">
              <input type="hidden" name="from" value={period.from} /><input type="hidden" name="to" value={period.to} />
              <div className="financials-fields">
                <label>Clearing account<input name="clearing" required maxLength={255} /></label>
                {sources.filter((source) => source.hasAmount).map(({ source, label }) => <label key={source}>{label} account<input name={source} required maxLength={255} /></label>)}
              </div>
              <label className="financials-confirm"><input type="checkbox" name="review" required /> I understand this export is for accountant review and may include demo records.</label>
              <button className="button button-primary" type="submit">Download QuickBooks CSV</button>
            </form>
          ) : <p>Select a period with nonzero recorded activity to prepare an export.</p>}
        </section>
      </>}
    </main>
  );
}

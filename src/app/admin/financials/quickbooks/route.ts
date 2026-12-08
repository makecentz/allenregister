import { can } from "@/lib/permissions";
import { loadStaffAccess } from "@/lib/staff-access";
import { createClient } from "@/lib/supabase/server";
import { loadRevenueReport } from "@/lib/revenue-report";
import { FINANCIAL_SOURCES, financialPeriod, financialRows, quickBooksJournal, type FinancialSource } from "@/lib/financials";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return new Response("Authentication required", { status: 401 });
  const access = await loadStaffAccess(supabase, data.claims.sub);
  if (!can(access, "reports")) return new Response("The Reports permission is required", { status: 403 });

  const form = await request.formData();
  const period = financialPeriod(form.get("from"), form.get("to"));
  const clearing = String(form.get("clearing") ?? "").trim();
  if (!period || !clearing || clearing.length > 255 || form.get("review") !== "on") {
    return new Response("Select a valid reporting period, enter the clearing account, and confirm review.", { status: 400 });
  }

  const rows = financialRows(await loadRevenueReport(supabase), period)
    .filter((row) => row.amount_cents !== 0);
  if (!rows.length) return new Response("There are no nonzero amounts to export for this period.", { status: 422 });

  const accounts: Partial<Record<FinancialSource, string>> = {};
  for (const source of Object.keys(FINANCIAL_SOURCES) as FinancialSource[]) {
    if (!rows.some((row) => row.source === source)) continue;
    const name = String(form.get(source) ?? "").trim();
    if (!name || name.length > 255 || name.toLowerCase() === clearing.toLowerCase()) {
      return new Response(`Enter a QuickBooks account for ${FINANCIAL_SOURCES[source]} different from the clearing account.`, { status: 400 });
    }
    accounts[source] = name;
  }

  return new Response(quickBooksJournal(rows, clearing, accounts), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename=art-bridge-quickbooks-${period.from}-to-${period.to}.csv`,
      "Cache-Control": "private, no-store",
    },
  });
}

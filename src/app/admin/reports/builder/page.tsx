import Link from "next/link";
import { redirect } from "next/navigation";
import { ReportBuilder } from "@/components/report-builder";
import { cleanSpec, specForRun, type ReportResult, type SavedReport, type SchemaTable } from "@/lib/report-builder";
import { requirePagePermission } from "@/lib/staff-access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export default async function ReportBuilderPage({
  searchParams,
}: {
  searchParams: Promise<{ report?: string | string[]; table?: string | string[] }>;
}) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login?next=/admin/reports/builder");
  await requirePagePermission(supabase, user.sub, "report_builder");
  const { report, table } = await searchParams;
  const reportId = typeof report === "string" ? report : null;

  const [schema, saved] = await Promise.all([
    supabase.rpc("report_builder_schema"),
    supabase.from("saved_reports").select("id,name,description,spec,updated_at").order("name"),
  ]);

  if (schema.error) {
    console.error("Unable to load report builder schema", schema.error);
    return (
      <main className="admin-page">
        <h1>Custom report builder</h1>
        <p role="alert">
          The report builder could not load. If this is the first time, run the latest database update
          (20261217090000_custom_report_builder.sql) in Supabase.
        </p>
        <Link className="button" href="/admin/reports">Back to reports</Link>
      </main>
    );
  }

  const savedReports: SavedReport[] = (saved.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    description: (row.description as string | null) ?? null,
    spec: cleanSpec(row.spec),
    updated_at: String(row.updated_at),
  }));

  const tables = (schema.data ?? []) as SchemaTable[];
  const initialTable = tables.find((candidate) => candidate.name === table)?.name ?? "";

  // Opening a saved report runs it straight away, so a link to it is ready to print.
  const opened = savedReports.find((saved) => saved.id === reportId) ?? null;
  let initialResult: ReportResult | null = null;
  let initialError = "";
  if (opened) {
    const { data, error } = await supabase.rpc("run_custom_report", { p_spec: specForRun(opened.spec) });
    if (error) initialError = error.message;
    else initialResult = data as ReportResult;
  }

  return (
    <main className="admin-page printable-report report-builder-page">
      <header className="admin-header no-print">
        <div>
          <p className="eyebrow">Reports</p>
          <h1>Report builder</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin/reports">Back to reports</Link>
        </div>
      </header>
      <p className="admin-page-intro no-print">
        Build your own report from any table: pick the columns you want (including details from linked tables),
        filter the rows, add totals, and sort. Run it to see the results here, then download a CSV or print / save
        it as a PDF. Save reports you use often so anyone with report builder access can run them again.
      </p>
      <ReportBuilder
        key={reportId ?? `new-${initialTable}`}
        tables={tables}
        savedReports={savedReports}
        initialReportId={opened?.id ?? null}
        initialResult={initialResult}
        initialError={initialError}
        initialTable={initialTable}
      />
    </main>
  );
}

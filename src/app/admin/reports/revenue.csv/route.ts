import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { loadStaffAccess } from "@/lib/staff-access";

import { loadRevenueReport } from "@/lib/revenue-report";

function csvValue(value: string | number | null | undefined) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

export async function GET() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user)
    return new NextResponse("Authentication required", { status: 401 });
  const access = await loadStaffAccess(supabase, user.sub);
  if (!can(access, "reports")) return new NextResponse("The Reports permission is required", { status: 403 });

  const rows = await loadRevenueReport(supabase);
  const csv = [
    "Source,Record ID,Description,Status,Amount,Created at",
    ...rows.map((row) => [row.source, row.id, row.description, row.status, (row.amount_cents / 100).toFixed(2), row.created_at].map(csvValue).join(",")),
  ].join("\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=allens-lane-revenue.csv",
      "Cache-Control": "no-store",
    },
  });
}

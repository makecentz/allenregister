import { NextResponse, type NextRequest } from "next/server";
import { can } from "@/lib/permissions";
import {
  loadScholarshipReport,
  parseReportFilters,
  scholarshipReportCsv,
} from "@/lib/scholarship-report";
import { loadStaffAccess } from "@/lib/staff-access";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) return new NextResponse("Authentication required", { status: 401 });
  const access = await loadStaffAccess(supabase, user.sub);
  if (!can(access, "scholarships"))
    return new NextResponse("The Scholarships permission is required", { status: 403 });

  const filters = parseReportFilters(Object.fromEntries(request.nextUrl.searchParams));
  const rows = await loadScholarshipReport(supabase, filters);
  const range = [filters.from, filters.to].filter(Boolean).join("-to-");
  return new NextResponse(scholarshipReportCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename=allens-lane-scholarships${range ? `-${range}` : ""}.csv`,
      "Cache-Control": "no-store",
    },
  });
}

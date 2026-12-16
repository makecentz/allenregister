import { NextResponse, type NextRequest } from "next/server";
import { rosterCsv } from "@/lib/camp-roster";
import { loadCampYearRosters } from "@/lib/camp-roster-data";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { loadStaffAccess } from "@/lib/staff-access";

// CSV download of a camp year's roster (optionally one week / age group).
export async function GET(request: NextRequest, { params }: { params: Promise<{ seasonId: string }> }) {
  const { seasonId } = await params;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) return new NextResponse("Authentication required", { status: 401 });
  const access = await loadStaffAccess(supabase, user.sub);
  if (!can(access, "catalog") && !can(access, "attendance")) {
    return new NextResponse("The Catalog or Attendance permission is required", { status: 403 });
  }
  const search = request.nextUrl.searchParams;
  const { groups } = await loadCampYearRosters(supabase, seasonId, {
    weekId: search.get("week") || undefined,
    ageGroup: search.get("group") || undefined,
    includeUnpaid: search.get("include") === "unpaid",
  });
  return new NextResponse(rosterCsv(groups), {
    headers: {
      "content-disposition": 'attachment; filename="camp-roster.csv"',
      "content-type": "text/csv; charset=utf-8",
    },
  });
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { createCampYear } from "@/app/admin/actions";
import { AdminCampYearForm } from "@/components/admin-camp-year-form";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";

export const instant = false;

export default async function NewCampYearPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login?next=/admin/camp/years/new");
  await requirePagePermission(supabase, user.sub, "catalog");
  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>Add camp year</h1>
        </div>
        <Link className="admin-home" href="/admin/camp">← Summer camp</Link>
      </header>
      {error ? <p className="form-error">{error}</p> : null}
      <AdminCampYearForm action={createCampYear} />
    </main>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminCampForm } from "@/components/admin-camp-form";
import { createCamp } from "@/app/admin/actions";
import { createClient } from "@/lib/supabase/server";
import { requirePagePermission } from "@/lib/staff-access";
export const instant = false;
export default async function NewCampPage({ searchParams }: { searchParams: Promise<{ error?: string; year?: string }> }) { const { error, year } = await searchParams; const supabase = await createClient(); const { data: claimsData } = await supabase.auth.getClaims(); const user = claimsData?.claims; if (!user) redirect("/login?next=/admin/camp/new"); await requirePagePermission(supabase, user.sub, "catalog"); const { data: years } = await supabase.from("camp_seasons").select("id,year,title").neq("status", "archived").order("year", { ascending: false }); return <main className="admin-page"><header className="admin-header"><div><p className="eyebrow">Allens Lane staff portal</p><h1>Add camp week</h1></div><Link className="admin-home" href={year ? `/admin/camp/years/${year}` : "/admin/camp"}>← Back</Link></header>{error ? <p className="form-error">{error}</p> : null}<AdminCampForm action={createCamp} defaultYearId={year ?? years?.[0]?.id} years={years ?? []} /></main>; }

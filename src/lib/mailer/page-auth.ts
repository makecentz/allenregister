import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** For Mailer pages: signed-in staff only. */
export async function mailerPage(path: string) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect(`/login?next=${encodeURIComponent(path)}`);
  const { data: role } = await supabase
    .from("staff_roles")
    .select("role")
    .eq("user_id", claims.claims.sub)
    .maybeSingle();
  if (!role) redirect("/admin");
  return {
    supabase,
    userId: claims.claims.sub as string,
    email: (claims.claims.email as string | undefined) ?? null,
    isAdmin: role.role === "admin",
  };
}

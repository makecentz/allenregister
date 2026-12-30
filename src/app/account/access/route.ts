import { afterSignInPath } from "@/lib/after-sign-in";
import { createClient } from "@/lib/supabase/server";

// Only the current session can ask where its own dashboard is.
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  const headers = { "Cache-Control": "private, no-store" };
  if (!id) return new Response(null, { status: 401, headers });
  return Response.json({ dashboard: await afterSignInPath(supabase, id) }, { headers });
}

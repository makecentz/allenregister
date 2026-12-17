import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next";

// Sign-in is a plain form POST (not a Server Action) so the browser does a
// full page load afterwards. A Server Action redirect is a client-side
// navigation, and the router could reuse what it cached for the destination
// while signed out (for example /account -> /login), which left people on the
// sign-in form after their first attempt.
export async function POST(request: NextRequest) {
  const formData = await request.formData();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNextPath(String(formData.get("next") ?? ""));

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const url = new URL("/login", request.url);
    url.searchParams.set("error", "We could not sign you in. Check your email and password.");
    url.searchParams.set("next", next);
    return NextResponse.redirect(url, 303);
  }
  return NextResponse.redirect(new URL(next, request.url), 303);
}

import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Plain form POST so the browser reloads fully and no signed-in pages stay in
// the client router cache after signing out.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const url = new URL("/login", request.url);
  url.searchParams.set("message", "You have been signed out.");
  return NextResponse.redirect(url, 303);
}

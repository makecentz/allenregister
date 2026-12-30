import { NextResponse, type NextRequest } from "next/server";
import { afterSignInPath } from "@/lib/after-sign-in";
import { safeNextPath } from "@/lib/safe-next";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Account creation here uses the admin API, so throttle bursts before provisioning.
// Keep the window and the number of entries bounded on each server instance.
const attempts = new Map<string, number>();
let minute = 0;
function allowSignup(headers: Headers) {
  const current = Math.floor(Date.now() / 60000);
  if (current !== minute) {
    attempts.clear();
    minute = current;
  }
  const address = headers.get("x-forwarded-for")?.split(",")[0].trim() || headers.get("x-real-ip");
  if (!address) return true;
  const count = attempts.get(address) ?? 0;
  if (count >= 10 || (!count && attempts.size >= 10000)) return false;
  attempts.set(address, count + 1);
  return true;
}

// Match the login form's full navigation so a signed-out router cache cannot
// send a newly signed-in person back to the login page.
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  // Next can normalize loopback URLs to localhost, while the browser and
  // the Host header still use the original numeric address.
  const host = request.headers.get("host");
  const formOrigin = host ? request.nextUrl.protocol + "//" + host : request.nextUrl.origin;
  if ((origin && origin !== formOrigin) || request.headers.get("sec-fetch-site") === "cross-site") {
    return new NextResponse(null, { status: 403 });
  }
  const form = await request.formData().catch(() => null);
  if (!form) return new NextResponse(null, { status: 400 });
  const next = safeNextPath(String(form.get("next") ?? ""));
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(form.get("password") ?? "");
  const fullName = String(form.get("fullName") ?? "").trim();
  const back = (error: string, page = "/signup") => {
    const url = new URL(page, origin || request.url);
    url.searchParams.set("error", error);
    url.searchParams.set("next", next);
    return NextResponse.redirect(url, 303);
  };
  if (!fullName || fullName.length > 120) return back("Enter your name using up to 120 characters.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    return back("Enter a valid email address.");
  if (password.length < 8) return back("Use a password with at least 8 characters.");
  if (form.get("legalAccepted") !== "yes")
    return back("Please accept the Terms of Use and Privacy Policy to create an account.");
  if (!allowSignup(request.headers)) return back("Too many attempts. Please try again in a minute.");

  // Only create a new user. Never confirm, change a password, or grant a role
  // on an existing account, including an imported family or a pending invite.
  let createdId: string;
  try {
    const { data, error } = await createAdminClient().auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error || !data.user) {
      if (error?.code === "weak_password") return back("Choose a stronger password and try again.");
      if (error?.code === "email_exists" || error?.code === "user_already_exists" || error?.status === 422)
        return back(
          "We couldn’t create this account. If you've signed up before, sign in or reset your password.",
        );
      return back("We couldn’t create your account right now. Please try again later.");
    }
    createdId = data.user.id;
  } catch {
    return back("We couldn’t create your account right now. Please try again later.");
  }

  // Sign in with the cookie-backed client, never the privileged client.
  const signIn = () => back("Your account was created. Please sign in to continue.", "/login");
  const supabase = await createClient();
  const result = await supabase.auth.signInWithPassword({ email, password }).catch(() => null);
  if (!result?.data.session || result.error) return signIn();
  if (result.data.user.id !== createdId) {
    await supabase.auth.signOut({ scope: "local" });
    return signIn();
  }
  // A customer who followed a staff-only link can wait on their personal
  // dashboard until granted access. Preserve public checkout and class links.
  const staffLink = /^\/admin(?:[/?#]|$)/.test(next);
  const destination = await afterSignInPath(supabase, createdId, staffLink ? undefined : next);
  return NextResponse.redirect(new URL(destination, origin || request.url), 303);
}

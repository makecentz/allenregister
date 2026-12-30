import { type EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { afterSignInPath } from "@/lib/after-sign-in";
import { createClient } from "@/lib/supabase/server";
import { recoveryCookie } from "@/lib/recovery-cookie";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const token = params.get("token_hash");
  const code = params.get("code");
  const type = params.get("type");
  const next = params.get("next");
  const reset = type === "recovery" || type === "invite" || next === "/update-password";
  function go(path: string) {
    const response = NextResponse.redirect(new URL(path, request.url), 303);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }

  const expired = () =>
    go(
      reset
        ? "/forgot-password?error=expired"
        : "/login?error=This+link+is+invalid+or+expired.+Please+sign+in+or+request+a+new+link.",
    );
  if (params.has("error") || params.has("error_code")) return expired();

  // Don't let link previews and inbox scanners spend a one-time token.
  // Each tab has a separate cookie so two open resets cannot switch accounts.
  if (token && (type === "recovery" || type === "invite")) {
    if (token.length > 512) return expired();
    const flow = crypto.randomUUID();
    const response = go("/update-password?reset=" + flow);
    response.cookies.set(recoveryCookie(flow), type + ":" + token, {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      maxAge: 3600,
      path: "/update-password",
    });
    return response;
  }

  const supabase = await createClient();
  if (code || (token && type && ["signup", "email", "email_change", "magiclink"].includes(type))) {
    const result = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ type: type as EmailOtpType, token_hash: token! });
    if (!result.error && result.data.user) {
      if (reset || ("redirectType" in result.data && result.data.redirectType === "PASSWORD_RECOVERY"))
        return go("/update-password");
      return go(await afterSignInPath(supabase, result.data.user.id, next));
    }
  }
  return expired();
}

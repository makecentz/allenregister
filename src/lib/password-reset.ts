import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { allowEmailRequest } from "@/lib/email-rate-limit";
import { escapeEmailHtml, sendTransactionalEmail } from "@/lib/email";

// Build email links from site configuration, never from user-supplied headers.
function resetOrigin() {
  const deployment = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const configured = process.env.NEXT_PUBLIC_SITE_URL || (deployment ? "https://" + deployment : "");
  if (!configured && process.env.VERCEL_ENV === "production") return "https://allenregister.vercel.app";
  if (!configured && process.env.NODE_ENV === "production") return null;
  const url = new URL(configured || "http://localhost:3000");
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) return null;
  return url.origin;
}

type ResetResult = "sent" | "unknown" | "limited" | "unavailable" | "same-browser" | "retry" | "cooldown";

export async function requestPasswordReset(
  supabase: SupabaseClient,
  email: string,
  requester: string | null,
  mode: "customer" | "staff" | "browser" = "customer",
): Promise<ResetResult> {
  const origin = resetOrigin();
  if (!origin) return "unavailable";
  const target = new URL("/auth/confirm", origin);
  target.searchParams.set("next", "/update-password");

  // A staff member and the recipient don't share browser cookies. Send a
  // one-time Supabase recovery token directly through the portal's mailer.
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const limits = await allowEmailRequest("recovery:" + email, requester ? "recovery:" + requester : null);
    if (!limits.requesterOk || !limits.emailOk) return "limited";
  }
  if (mode !== "browser" && process.env.RESEND_API_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { data, error } = await createAdminClient().auth.admin.generateLink({ type: "recovery", email });
    if (error?.code === "user_not_found" || error?.status === 404) return "unknown";
    if (error || !data.properties?.hashed_token || !data.user?.email) return "unavailable";

    target.searchParams.set("type", "recovery");
    target.searchParams.set("token_hash", data.properties.hashed_token);
    const link = target.href;
    const result = await sendTransactionalEmail({
      to: data.user.email,
      subject: "Reset your Allens Lane password",
      html: `<p>Use this one-time link to choose a new password for your Allens Lane Art Center account.</p>
        <p><a href="${escapeEmailHtml(link)}">Reset my password</a></p>
        <p>Only the newest link works. If you didn’t request a reset, you can ignore this email.</p>`,
      text: `Choose a new password for your Allens Lane Art Center account: ${link}\n\nOnly the newest link works. If you didn’t request a reset, you can ignore this email.`,
    });
    if (result.delivered) return "sent";
    // Generating a link starts Supabase's cooldown. An instant backup send
    // would be rejected and might invalidate a link already in transit.
    return result.reason === "rejected" ? "retry" : "unavailable";
  }

  // Native Supabase email uses a code verifier stored in the requesting
  // browser. It can only be used by someone requesting their own reset.
  if (mode === "staff") return "unavailable";
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: target.href });
  if (error?.status === 429) return "cooldown";
  return error ? "unavailable" : "same-browser";
}

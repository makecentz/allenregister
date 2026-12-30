"use server";

import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { afterSignInPath } from "@/lib/after-sign-in";
import { createClient } from "@/lib/supabase/server";
import { requestPasswordReset } from "@/lib/password-reset";
import { recoveryCookie, validRecoveryFlow } from "@/lib/recovery-cookie";

const EXPIRED = "/forgot-password?error=expired";

export async function sendPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    redirect("/forgot-password?error=email");
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip");
  const browser = formData.get("delivery") === "browser";
  const result = await requestPasswordReset(
    await createClient(),
    email,
    ip,
    browser ? "browser" : "customer",
  ).catch(() => "unavailable");
  if (result === "retry" || result === "cooldown") redirect("/forgot-password?delivery=browser&error=retry");
  if (result === "limited") redirect("/forgot-password?error=limited");
  if (result === "unavailable") redirect("/forgot-password?error=unavailable");
  // The same response for existing and unknown accounts.
  redirect(
    result === "same-browser" ? "/forgot-password?sent=1&delivery=browser" : "/forgot-password?sent=1",
  );
}

export async function updatePassword(formData: FormData) {
  // Preserve spaces exactly as entered, just like signup and sign-in.
  const password = String(formData.get("password") ?? "");
  const flow = String(formData.get("reset") ?? "");
  if (flow && !validRecoveryFlow(flow)) redirect(EXPIRED);
  const back = "/update-password?" + (flow ? "reset=" + flow + "&" : "");
  if (password.length < 8) redirect(back + "error=short");
  if (password !== formData.get("confirmPassword")) redirect(back + "error=mismatch");

  const supabase = await createClient();
  if (flow) {
    const jar = await cookies();
    const name = recoveryCookie(flow);
    const proof = jar.get(name)?.value;
    if (!proof) redirect(EXPIRED);
    jar.set(name, "", { maxAge: 0, path: "/update-password" });
    const type = proof.startsWith("invite:") ? "invite" : "recovery";
    const token = proof.slice(type.length + 1);
    if (!proof.startsWith(type + ":") || !token) redirect(EXPIRED);
    const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: token });
    // Never fall back to an unrelated session already open in this browser.
    if (error || !data.session || !data.user) redirect(EXPIRED);
  } else {
    // Native code exchange and a retry after a password policy error both
    // have a verified session. Re-check it in case of sign-out or a tab switch.
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user || data.user.id !== formData.get("account")) redirect(EXPIRED);
  }
  const { data, error } = await supabase.auth.updateUser({ password });
  if (error) {
    const reason =
      error.code === "same_password" ? "same" : error.code === "weak_password" ? "weak" : "failed";
    redirect("/update-password?error=" + reason);
  }
  redirect(await afterSignInPath(supabase, data.user.id));
}

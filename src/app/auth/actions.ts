"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { afterSignInPath } from "@/lib/after-sign-in";
import { createClient } from "@/lib/supabase/server";

function value(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function withMessage(path: string, key: "error" | "message", message: string) {
  return `${path}?${key}=${encodeURIComponent(message)}`;
}

export async function sendPasswordReset(formData: FormData) {
  const supabase = await createClient();
  const origin = (await headers()).get("origin") ?? "";
  const { error } = await supabase.auth.resetPasswordForEmail(value(formData, "email"), { redirectTo: `${origin}/auth/confirm?next=/update-password` });
  if (error) redirect(withMessage("/forgot-password", "error", error.message));
  redirect(withMessage("/login", "message", "If an account exists for this address, we sent password-reset instructions."));
}

export async function updatePassword(formData: FormData) {
  const password = value(formData, "password");
  if (password.length < 8) redirect(withMessage("/update-password", "error", "Use a password of at least 8 characters."));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.updateUser({ password });
  if (error) redirect(withMessage("/update-password", "error", error.message));
  redirect(await afterSignInPath(supabase, data.user.id));
}

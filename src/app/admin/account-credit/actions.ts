"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function cents(value: string) {
  const amount = Number(value.replace(/[$,\s]/g, ""));
  return Number.isFinite(amount) ? Math.round(amount * 100) : NaN;
}

function go(accountId: string, key: "message" | "error", value: string): never {
  redirect(`/admin/account-credit?account=${encodeURIComponent(accountId)}&${key}=${encodeURIComponent(value)}`);
}

async function staffClient(accountId: string) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect(`/login?next=${encodeURIComponent(`/admin/account-credit?account=${accountId}`)}`);
  return supabase;
}

export async function convertRegistrationToCredit(formData: FormData) {
  const accountId = text(formData, "accountId");
  const supabase = await staffClient(accountId);
  const amount = cents(text(formData, "amount"));
  const { error } = await supabase.rpc("convert_registration_to_credit", {
    p_registration_id: text(formData, "registrationId"),
    p_amount_cents: amount,
    p_note: text(formData, "note"),
  });
  if (error) go(accountId, "error", error.message);
  revalidatePath("/admin/account-credit");
  revalidatePath("/account");
  go(accountId, "message", "The class was cancelled and the credit added to the household.");
}

export async function adjustAccountCredit(formData: FormData) {
  const accountId = text(formData, "accountId");
  const supabase = await staffClient(accountId);
  const amount = cents(text(formData, "amount"));
  const signed = text(formData, "direction") === "remove" ? -Math.abs(amount) : Math.abs(amount);
  const { error } = await supabase.rpc("adjust_account_credit", {
    p_account_id: accountId,
    p_amount_cents: signed,
    p_note: text(formData, "note"),
  });
  if (error) go(accountId, "error", error.message);
  revalidatePath("/admin/account-credit");
  revalidatePath("/account");
  go(accountId, "message", "Credit updated.");
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { participantProblem } from "@/lib/participant-validation";
import { accountHolderName } from "@/lib/participants";
import { resendTicketsForAccount } from "@/lib/ticket-resend";

function field(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

async function accountClient() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/account");
  return { supabase, userId: claims.claims.sub };
}

export async function saveProfile(formData: FormData) {
  const fullName = field(formData, "fullName");
  if (!fullName || fullName.length > 120)
    redirect("/account?error=Enter+a+name+of+120+characters+or+fewer.#household");
  const { supabase, userId } = await accountClient();
  const { error: profileError } = await supabase
    .from("profiles")
    .upsert({ id: userId, full_name: fullName });
  if (profileError)
    redirect(`/account?error=${encodeURIComponent(profileError.message)}#household`);
  const { error: authError } = await supabase.auth.updateUser({
    data: { full_name: fullName },
  });
  if (authError)
    redirect(`/account?error=${encodeURIComponent(authError.message)}#household`);
  const accountHolder = accountHolderName(fullName);
  if (accountHolder) {
    const { error: participantError } = await supabase
      .from("participants")
      .update({
        first_name: accountHolder.firstName,
        last_name: accountHolder.lastName,
      })
      .eq("account_id", userId)
      .eq("is_account_holder", true);
    if (participantError)
      redirect(`/account?error=${encodeURIComponent(participantError.message)}#household`);
  }
  revalidatePath("/");
  revalidatePath("/account");
  redirect("/account?message=Profile+saved.#household");
}

export async function saveParticipant(formData: FormData) {
  const id = field(formData, "participantId");
  const firstName = field(formData, "firstName");
  const lastName = field(formData, "lastName");
  const birthDate = field(formData, "birthDate");
  const problem = participantProblem({ firstName, lastName, birthDate });
  if (problem) redirect(`/account?error=${encodeURIComponent(problem)}#household`);
  const { supabase, userId } = await accountClient();
  const payload = {
    first_name: firstName,
    last_name: lastName,
    birth_date: birthDate,
  };
  const { error } = id
    ? await supabase
        .from("participants")
        .update(payload)
        .eq("id", id)
        .eq("account_id", userId)
    : await supabase
        .from("participants")
        .insert({ ...payload, account_id: userId });
  if (error) redirect(`/account?error=${encodeURIComponent(error.message)}#household`);
  revalidatePath("/account");
  redirect("/account?message=Participant+saved.#household");
}

export async function withdrawScholarship(formData: FormData) {
  const id = field(formData, "scholarshipId");
  const { supabase, userId } = await accountClient();
  const { error } = await supabase
    .from("scholarships")
    .update({ status: "withdrawn", updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("account_id", userId)
    .eq("status", "submitted");
  if (error) redirect(`/account?error=${encodeURIComponent(error.message)}#scholarships`);
  revalidatePath("/account");
  redirect("/account?message=Scholarship+application+withdrawn.#scholarships");
}

export async function emailMyTickets() {
  const { userId } = await accountClient();
  let result: { ok: boolean; message: string };
  try {
    result = await resendTicketsForAccount(userId);
  } catch {
    result = { ok: false, message: "We couldn't resend your tickets right now. Please try again shortly." };
  }
  redirect(`/account?${result.ok ? "message" : "error"}=${encodeURIComponent(result.message)}#tickets`);
}

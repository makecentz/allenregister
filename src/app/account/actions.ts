"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { participantProblem } from "@/lib/participant-validation";
import { accountHolderName } from "@/lib/participants";
import { INCOME_RANGES, REQUESTED_PERCENTS } from "@/lib/scholarships";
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
    redirect("/account?error=Enter+a+name+of+120+characters+or+fewer.");
  const { supabase, userId } = await accountClient();
  const { error: profileError } = await supabase
    .from("profiles")
    .upsert({ id: userId, full_name: fullName });
  if (profileError)
    redirect(`/account?error=${encodeURIComponent(profileError.message)}`);
  const { error: authError } = await supabase.auth.updateUser({
    data: { full_name: fullName },
  });
  if (authError)
    redirect(`/account?error=${encodeURIComponent(authError.message)}`);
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
      redirect(`/account?error=${encodeURIComponent(participantError.message)}`);
  }
  revalidatePath("/");
  revalidatePath("/account");
  redirect("/account?message=Profile+saved.");
}

export async function saveParticipant(formData: FormData) {
  const id = field(formData, "participantId");
  const firstName = field(formData, "firstName");
  const lastName = field(formData, "lastName");
  const birthDate = field(formData, "birthDate");
  const problem = participantProblem({ firstName, lastName, birthDate });
  if (problem) redirect(`/account?error=${encodeURIComponent(problem)}`);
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
  if (error) redirect(`/account?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/account");
  redirect("/account?message=Participant+saved.");
}

export async function applyForScholarship(formData: FormData) {
  const participantId = field(formData, "participantId") || null;
  const programInterest = field(formData, "programInterest");
  const householdSize = Number(field(formData, "householdSize"));
  const incomeRange = field(formData, "incomeRange");
  const requestedPercent = Number(field(formData, "requestedPercent"));
  const reason = field(formData, "reason");
  if (
    !Number.isInteger(householdSize) ||
    householdSize < 1 ||
    householdSize > 20 ||
    !INCOME_RANGES.some((range) => range.value === incomeRange) ||
    !(REQUESTED_PERCENTS as readonly number[]).includes(requestedPercent)
  )
    redirect("/account?error=Please+complete+every+scholarship+question.#scholarships");
  if (reason.length < 20 || reason.length > 2000)
    redirect(
      "/account?error=Please+share+a+few+sentences+(at+least+20+characters)+about+your+request.#scholarships",
    );
  if (programInterest.length > 200)
    redirect("/account?error=Program+interest+is+too+long.#scholarships");
  const { supabase, userId } = await accountClient();
  const { count } = await supabase
    .from("scholarships")
    .select("id", { count: "exact", head: true })
    .eq("account_id", userId)
    .eq("status", "submitted");
  if ((count ?? 0) > 0)
    redirect(
      "/account?error=You+already+have+an+application+under+review.#scholarships",
    );
  const { error } = await supabase.from("scholarships").insert({
    account_id: userId,
    participant_id: participantId,
    program_interest: programInterest || null,
    household_size: householdSize,
    income_range: incomeRange,
    requested_percent: requestedPercent,
    reason,
  });
  if (error) redirect(`/account?error=${encodeURIComponent(error.message)}#scholarships`);
  revalidatePath("/account");
  revalidatePath("/admin/scholarships");
  redirect(
    "/account?message=Thank+you.+Your+scholarship+application+was+submitted+for+review.#scholarships",
  );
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

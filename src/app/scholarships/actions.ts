"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { escapeEmailHtml, sendTransactionalEmail } from "@/lib/email";
import { participantProblem } from "@/lib/participant-validation";
import {
  incomeRangeForCents,
  parseScholarshipApplication,
  scholarshipTypeLabel,
} from "@/lib/scholarships";
import { createClient } from "@/lib/supabase/server";

export type ScholarshipFormState = {
  error: string | null;
  values: Record<string, string>;
};

function sameName(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

export async function submitScholarshipApplication(
  _previous: ScholarshipFormState,
  formData: FormData,
): Promise<ScholarshipFormState> {
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries())
    if (typeof value === "string") values[key] = value;
  const field = (name: string) => String(values[name] ?? "").trim();

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const user = claims?.claims;
  if (!user) redirect("/login?next=/scholarships");
  const userId = user.sub as string;

  const parsed = parseScholarshipApplication(field, (student) =>
    participantProblem(student),
  );
  if ("error" in parsed) return { error: parsed.error, values };
  const application = parsed.value;

  const { count } = await supabase
    .from("scholarships")
    .select("id", { count: "exact", head: true })
    .eq("account_id", userId)
    .eq("status", "submitted");
  if ((count ?? 0) > 0)
    return {
      error:
        "You already have a scholarship application under review. You can see it on your account page.",
      values,
    };

  // Each student becomes a household member on the family's account (or is
  // matched to one that is already there with the same name and birthday).
  const { data: existing } = await supabase
    .from("participants")
    .select("id,first_name,last_name,birth_date")
    .eq("account_id", userId);
  const students: {
    participant_id: string;
    first_name: string;
    last_name: string;
    birth_date: string;
  }[] = [];
  for (const student of application.students) {
    let participantId = (existing ?? []).find(
      (row) =>
        sameName(row.first_name, student.firstName) &&
        sameName(row.last_name, student.lastName) &&
        row.birth_date === student.birthDate,
    )?.id;
    if (!participantId) {
      const { data: created, error } = await supabase
        .from("participants")
        .insert({
          account_id: userId,
          first_name: student.firstName,
          last_name: student.lastName,
          birth_date: student.birthDate,
        })
        .select("id")
        .single();
      if (error || !created)
        return {
          error: `We could not add ${student.firstName} to your household. ${error?.message ?? ""}`.trim(),
          values,
        };
      participantId = created.id as string;
    }
    students.push({
      participant_id: participantId,
      first_name: student.firstName,
      last_name: student.lastName,
      birth_date: student.birthDate,
    });
  }

  const { error } = await supabase.from("scholarships").insert({
    account_id: userId,
    participant_id: students[0].participant_id,
    students,
    program_interest: application.programInterest,
    household_size: application.householdSize,
    income_range: incomeRangeForCents(application.annualIncomeCents),
    annual_income_cents: application.annualIncomeCents,
    requested_percent: application.requestedPercent,
    reason: application.artStatement,
    contact_email: application.contactEmail,
    guardian_names: application.guardianNames,
    guardian_phone: application.guardianPhone,
    proof_of_income: application.proofOfIncome,
    circumstances: application.circumstances || null,
    additional_notes: application.additionalNotes || null,
  });
  if (error) return { error: error.message, values };

  const names = students.map((student) => student.first_name).join(", ");
  const message = `Thank you for applying for an Allens Lane Art Center scholarship for ${names} (${scholarshipTypeLabel(application.requestedPercent)}, ${application.programInterest}). Submitting an application does not guarantee a scholarship. We will be in touch, and we may ask for proof of income then. Please do not send financial documents until we ask for them.`;
  await sendTransactionalEmail({
    to: application.contactEmail,
    subject: "We received your Allens Lane scholarship application",
    html: `<p>${escapeEmailHtml(message)}</p>`,
    text: message,
  });

  revalidatePath("/account");
  revalidatePath("/admin/scholarships");
  redirect("/scholarships?submitted=1");
}

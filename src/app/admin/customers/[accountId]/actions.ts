"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { camperDetailsFromForm, camperDetailsToRow } from "@/lib/camp";
import { parseBalance } from "@/lib/customer-history";
import { requireStaffPermission } from "@/lib/staff-access";

type FlagTool = "flag_account" | "unflag_account" | "add_account_note";

async function run(formData: FormData, tool: FlagTool, done: string) {
  const accountId = String(formData.get("accountId") ?? "");
  const page = `/admin/customers/${encodeURIComponent(accountId)}`;
  const { supabase } = await requireStaffPermission("customers", page);
  const { error } = await supabase.rpc(tool, {
    p_account_id: accountId,
    p_note: String(formData.get("note") ?? ""),
  });
  if (error) redirect(`${page}?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin/customers");
  redirect(`${page}?message=${encodeURIComponent(done)}`);
}

export async function flagAccount(formData: FormData) {
  await run(formData, "flag_account", "Account flagged. They will be asked to call the office.");
}

export async function unflagAccount(formData: FormData) {
  await run(formData, "unflag_account", "Flag removed. They can use their account again.");
}

export async function addAccountNote(formData: FormData) {
  await run(formData, "add_account_note", "Note added.");
}

const DETAIL_FIELDS = [
  "salutation",
  "gender",
  "birth_date",
  "phone",
  "other_phone",
  "other_email",
  "street",
  "city",
  "state",
  "zip",
  "emergency_contact",
  "other_adults",
  "company",
  "job_title",
  "customer_since",
] as const;

export async function saveCustomerDetails(formData: FormData) {
  const accountId = String(formData.get("accountId") ?? "");
  const page = `/admin/customers/${encodeURIComponent(accountId)}`;
  const { supabase } = await requireStaffPermission("customers", page);
  const values = Object.fromEntries(
    DETAIL_FIELDS.map((field) => [field, String(formData.get(field) ?? "").trim() || null]),
  );
  const balance = parseBalance(String(formData.get("balance") ?? ""));
  if (balance === undefined) redirect(`${page}?error=${encodeURIComponent("Enter the balance in dollars, like 25 or 12.50.")}`);
  const { error } = await supabase.from("customer_details").upsert({
    id: accountId,
    ...values,
    balance_cents: balance,
    credit_hold: formData.get("credit_hold") === "yes",
    do_not_contact: formData.get("do_not_contact") === "yes",
  });
  if (error) redirect(`${page}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(page);
  redirect(`${page}?message=${encodeURIComponent("Customer details saved.")}`);
}

export async function saveCamperDetails(formData: FormData) {
  const accountId = String(formData.get("accountId") ?? "");
  const participantId = String(formData.get("participantId") ?? "");
  const page = `/admin/customers/${encodeURIComponent(accountId)}`;
  const back = (key: "message" | "error", text: string) =>
    `${page}?camper=${encodeURIComponent(participantId)}&${key}=${encodeURIComponent(text)}`;
  const { supabase } = await requireStaffPermission("customers", page);
  const answers = camperDetailsFromForm(formData);
  // An unchecked box is not sent at all, and it means no.
  const details = { ...answers, photoPermission: answers.photoPermission || ("no" as const) };
  const medication = [details.medicationName, details.medicationDosage, details.medicationFrequency, details.medicationInstructions];
  // Medication details are only kept when the answer is yes, so don't drop them silently.
  if (details.requiresMedication !== "yes" && medication.some(Boolean))
    redirect(back("error", "To keep the medication details, set “Needs medication during camp” to Yes. Otherwise clear them."));
  const { error } = await supabase.rpc("save_camper_details", {
    p_participant_id: participantId,
    p_first_name: String(formData.get("firstName") ?? ""),
    p_last_name: String(formData.get("lastName") ?? ""),
    p_birth_date: String(formData.get("birthDate") ?? "") || null,
    p_details: camperDetailsToRow(details),
  });
  if (error) redirect(back("error", error.message));
  revalidatePath(page);
  redirect(back("message", "Camper details saved."));
}

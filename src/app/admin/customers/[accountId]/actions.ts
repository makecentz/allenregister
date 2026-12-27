"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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

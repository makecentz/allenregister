import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

export const CREDIT_KIND_LABELS: Record<string, string> = {
  unused_class: "Unused class",
  staff_adjustment: "Adjustment by Allens Lane",
  checkout: "Used at checkout",
  scholarship: "Scholarship award",
};

/** Balance and the part not held by an open checkout, in cents. */
export async function accountCreditSummary(supabase: Client, accountId: string) {
  const { data, error } = await supabase.rpc("account_credit_summary", { p_account_id: accountId });
  const row = Array.isArray(data) ? data[0] : null;
  return {
    unavailable: !!error || !row,
    balanceCents: Number(row?.balance_cents ?? 0),
    availableCents: Number(row?.available_cents ?? 0),
  };
}

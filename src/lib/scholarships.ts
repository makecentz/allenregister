import type { SupabaseClient } from "@supabase/supabase-js";

export const INCOME_RANGES = [
  { value: "under_35k", label: "Under $35,000" },
  { value: "35k_60k", label: "$35,000 – $60,000" },
  { value: "60k_90k", label: "$60,000 – $90,000" },
  { value: "90k_plus", label: "Over $90,000" },
  { value: "prefer_not", label: "Prefer not to say" },
] as const;

export const REQUESTED_PERCENTS = [25, 50, 75, 100] as const;

export function incomeRangeLabel(value: string) {
  return INCOME_RANGES.find((range) => range.value === value)?.label ?? value;
}

export function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

// Returns the best scholarship percentage the account can use today, or null.
export async function activeScholarshipPercent(
  supabase: SupabaseClient,
  accountId: string,
) {
  const { data } = await supabase
    .from("scholarships")
    .select("award_percent,award_budget_cents,used_cents")
    .eq("account_id", accountId)
    .eq("status", "approved")
    .gte("valid_until", todayIsoDate())
    .order("award_percent", { ascending: false });
  const usable = (data ?? []).find(
    (award) => (award.award_budget_cents ?? 0) > award.used_cents,
  );
  return usable?.award_percent ?? null;
}

export function isoDateFromToday(days: number) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

import type { SupabaseClient } from "@supabase/supabase-js";

// Counts across every customer account, staff left out. The money fields are
// null for staff without the Reports permission.
export type CustomerTotals = {
  accounts: number;
  imported: number;
  with_children: number;
  children: number;
  camp_age_children: number;
  members: number;
  past_camp: number;
  past_class: number;
  past_tuition_cents: number | null;
  past_donation_cents: number | null;
};

export async function loadCustomerTotals(supabase: SupabaseClient) {
  const { data, error } = await supabase.rpc("customer_totals");
  return { totals: (data ?? null) as CustomerTotals | null, error };
}

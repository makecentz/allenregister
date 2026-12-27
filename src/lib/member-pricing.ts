import type { SupabaseClient } from "@supabase/supabase-js";
import { isMembershipActive } from "@/lib/membership-status";

// The database decides what a class costs (member_class_price). These helpers
// only tell people about it before they pay.

export type DraftPrice = { priceCents: number; memberPrice: boolean };

/** Today's price for each of the signed-in person's unpaid registrations. */
export async function loadDraftPrices(supabase: SupabaseClient): Promise<Map<string, DraftPrice>> {
  const { data } = await supabase.rpc("my_draft_registration_prices");
  return new Map(
    ((data ?? []) as { registration_id: string; price_cents: number; member_price: boolean }[]).map((row) => [
      row.registration_id,
      { priceCents: row.price_cents, memberPrice: row.member_price },
    ]),
  );
}

export type MembershipPlan = { status: string; expires_at: string; catalog_items: { audience: string | null } | null };

/** Who in the household gets the member price for a class, or null for nobody. */
export function memberPriceOffer(
  item: { item_type: string; price_cents: number; metadata: unknown },
  memberships: MembershipPlan[],
): { priceCents: number; covers: "household" | "account holder" } | null {
  const priceCents = (item.metadata as { member_price_cents?: unknown } | null)?.member_price_cents;
  if (item.item_type !== "class" || typeof priceCents !== "number" || priceCents <= 0 || priceCents >= item.price_cents)
    return null;
  const current = memberships.filter((entry) => isMembershipActive(entry.status, entry.expires_at));
  if (!current.length) return null;
  const household = current.some((entry) => entry.catalog_items?.audience?.toLowerCase() !== "individual");
  return { priceCents, covers: household ? "household" : "account holder" };
}

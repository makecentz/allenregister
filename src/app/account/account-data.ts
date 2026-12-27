import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { accountCreditSummary } from "@/lib/account-credit";
import { loadDraftPrices } from "@/lib/member-pricing";
import { isMembershipActive } from "@/lib/membership-status";
import type { Registration, WalletTicket } from "@/lib/account-overview";

export type AccountData = Awaited<ReturnType<typeof loadAccount>>;
export async function loadAccount() {
  await connection();
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims;
  if (!user) redirect("/login");
  const name = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "";
  let { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.sub)
    .maybeSingle();
  if (!profile) {
    const { data: createdProfile } = await supabase
      .from("profiles")
      .insert({ id: user.sub, full_name: name })
      .select("full_name")
      .single();
    profile = createdProfile;
  }
  const displayName = profile?.full_name?.trim() || name.trim() || user.email || "My account";

  const [
    { data: staffRole },
    { data: registrations },
    { data: orders },
    { data: membershipRecords },
    { data: tickets },
    { data: participants },
    { data: donations },
    { data: giftCertificates },
    { data: waitlistEntries },
    { data: scholarships },
    { data: paymentPlans },
    credit,
    { data: creditEntries },
    draftPrices,
  ] = await Promise.all([
    supabase.from("staff_roles").select("role").eq("user_id", user.sub).maybeSingle(),

    supabase
      .from("registrations")
      .select(
        "id,status,price_cents,created_at,catalog_items(id,title,item_type,starts_on,ends_on,location,metadata),participants(first_name,last_name)",
      )
      .eq("account_id", user.sub)
      .order("created_at", { ascending: false }),
    supabase
      .from("orders")
      .select("id,status,subtotal_cents,created_at,order_items(title,quantity,item_type)")
      .eq("account_id", user.sub)
      .order("created_at", { ascending: false }),
    supabase
      .from("memberships")
      .select("id,status,starts_at,expires_at,catalog_items(title)")
      .eq("account_id", user.sub)
      .order("expires_at", { ascending: false }),
    supabase
      .from("tickets")
      .select(
        "id,status,ticket_types(name,catalog_sessions(id,starts_at,doors_open_at,ends_at,location,catalog_items(id,title,location))),ticket_orders!inner(account_id)",
      )
      .eq("ticket_orders.account_id", user.sub)
      .in("status", ["issued", "checked_in"])
      .order("created_at", { ascending: false }),
    supabase
      .from("participants")
      .select("id,first_name,last_name,birth_date")
      .eq("account_id", user.sub)
      .order("first_name"),
    supabase
      .from("donations")
      .select("id,status,amount_cents,created_at,donation_funds(name)")
      .eq("account_id", user.sub)
      .order("created_at", { ascending: false }),
    supabase
      .from("gift_certificates")
      .select("id,recipient_name,code,balance_cents,status,created_at")
      .eq("purchaser_id", user.sub)
      .order("created_at", { ascending: false }),
    supabase
      .from("waitlist_entries")
      .select(
        "id,status,created_at,catalog_item_id,catalog_items(title,item_type),participants(id,first_name,last_name)",
      )
      .eq("account_id", user.sub)
      .in("status", ["waiting", "offered"])
      .order("created_at", { ascending: true }),
    supabase
      .from("scholarships")
      .select(
        "id,status,requested_percent,award_type,award_percent,award_budget_cents,used_cents,valid_until,period_start,period_end,program_interest,staff_note,students,created_at",
      )
      .eq("account_id", user.sub)
      .order("created_at", { ascending: false }),
    supabase
      .from("payment_plans")
      .select(
        "id,status,total_cents,installment_count,installment_cents,paid_count,paid_cents,next_payment_at,created_at,registrations(catalog_items(title))",
      )
      .eq("account_id", user.sub)
      .in("status", ["active", "past_due", "completed"])
      .order("created_at", { ascending: false }),
    accountCreditSummary(supabase, user.sub),
    supabase
      .from("account_credit_entries")
      .select(
        "id,amount_cents,kind,note,created_at,source:registrations!account_credit_entries_source_registration_id_fkey(catalog_items(title))",
      )
      .eq("account_id", user.sub)
      .order("created_at", { ascending: false })
      .limit(20),
    loadDraftPrices(supabase),
  ]);

  const memberships = (membershipRecords ?? []).map((membership) => ({
    ...membership,
    isActive: isMembershipActive(membership.status, membership.expires_at),
    title: (membership.catalog_items as { title?: string } | null)?.title ?? "Allens Lane membership",
  }));
  return {
    name: displayName,
    fullName: profile?.full_name || name,
    email: user.email,
    staffRole: staffRole?.role,
    registrations: (registrations ?? []) as unknown as Registration[],
    tickets: (tickets ?? []) as unknown as WalletTicket[],
    orders,
    memberships,
    participants,
    donations,
    giftCertificates,
    waitlistEntries,
    scholarships,
    paymentPlans,
    credit,
    creditEntries,
    draftPrices,
    activeMemberships: memberships.filter((membership) => membership.isActive),
    unavailable: {
      registrations: !registrations,
      tickets: !tickets,
      memberships: !membershipRecords,
    },
  };
}

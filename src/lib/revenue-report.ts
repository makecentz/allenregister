import type { createClient } from "@/lib/supabase/server";

import { readReportRows } from "@/lib/operations-report";

type RevenueRow = {
  id: string;
  source: string;
  status: string;
  created_at: string;
  amount_cents: number;
  description: string;
};

export async function loadRevenueReport(supabase: Awaited<ReturnType<typeof createClient>>) {
  const [registrations, orders, tickets, donations] =
    await Promise.all([
      readReportRows((after) => {
        const query = supabase
        .from("registrations")
        .select("id,status,price_cents,created_at,catalog_items(title)")
        .eq("status", "confirmed").order("id").limit(500);
        return (after ? query.gt("id", after) : query).throwOnError();
      }),
      readReportRows((after) => {
        const query = supabase
        .from("orders")
        .select("id,status,subtotal_cents,created_at")
        .eq("status", "paid").order("id").limit(500);
        return (after ? query.gt("id", after) : query).throwOnError();
      }),
      readReportRows((after) => {
        const query = supabase
        .from("ticket_orders")
        .select("id,status,total_cents,created_at,catalog_sessions(catalog_items(title))")
        .eq("status", "paid").order("id").limit(500);
        return (after ? query.gt("id", after) : query).throwOnError();
      }),
      readReportRows((after) => {
        const query = supabase
        .from("donations")
        .select("id,status,amount_cents,created_at,donation_funds(name)")
        .eq("status", "paid").order("id").limit(500);
        return (after ? query.gt("id", after) : query).throwOnError();
      }),
    ]);
  return ([
    ...((registrations ?? []) as unknown as { id: string; status: string; price_cents: number; created_at: string; catalog_items: { title?: string } | null }[]).map((row) => ({ id: row.id, source: "Registration", status: row.status, created_at: row.created_at, amount_cents: row.price_cents, description: row.catalog_items?.title ?? "Registration" })),
    ...((orders ?? []) as { id: string; status: string; subtotal_cents: number; created_at: string }[]).map((row) => ({ id: row.id, source: "Commerce", status: row.status, created_at: row.created_at, amount_cents: row.subtotal_cents, description: "Shop or membership order" })),
    ...((tickets ?? []) as unknown as { id: string; status: string; total_cents: number; created_at: string; catalog_sessions: { catalog_items?: { title?: string } | null } | null }[]).map((row) => ({ id: row.id, source: "Ticketing", status: row.status, created_at: row.created_at, amount_cents: row.total_cents, description: row.catalog_sessions?.catalog_items?.title ?? "Ticket order" })),
    ...((donations ?? []) as unknown as { id: string; status: string; amount_cents: number; created_at: string; donation_funds: { name?: string } | null }[]).map((row) => ({ id: row.id, source: "Donation", status: row.status, created_at: row.created_at, amount_cents: row.amount_cents, description: row.donation_funds?.name ?? "Donation" })),
  ] satisfies RevenueRow[]).sort((left, right) => right.created_at.localeCompare(left.created_at));
}

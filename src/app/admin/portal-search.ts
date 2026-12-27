"use server";

import { can } from "@/lib/permissions";
import { loadStaffAccess } from "@/lib/staff-access";
import { createClient } from "@/lib/supabase/server";

export type SearchMatch = { title: string; section: string; href: string };

export async function searchPortal(value: string) {
  const q = typeof value === "string" ? value.trim().slice(0, 80) : "";
  if (q.length < 2) return [];
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return [];
  const access = await loadStaffAccess(supabase, data.claims.sub);
  if (!access) return [];
  const term = q.replace(/[%_*\\]/g, "");
  const [customers, items] = await Promise.all([
    can(access, "customers") ? supabase.rpc("find_customer_accounts", { p_search: q }).limit(5) : null,
    can(access, "catalog") && term.length >= 2
      ? supabase
          .from("catalog_items")
          .select("id,title,item_type")
          .in("item_type", ["class", "event", "camp"])
          .ilike("title", `%${term}%`)
          .order("title")
          .limit(5)
      : null,
  ]);
  if (customers?.error || items?.error) throw new Error("Search unavailable");
  const matches: SearchMatch[] = [];
  for (const row of customers?.data ?? []) {
    matches.push({
      title: row.full_name || row.email || "Customer",
      section: "Customer",
      href: `/admin/customers/${row.account_id}`,
    });
  }
  for (const row of items?.data ?? []) {
    const route = row.item_type === "class" ? "classes" : row.item_type === "event" ? "events" : "camp";
    matches.push({ title: row.title, section: row.item_type, href: `/admin/${route}/${row.id}` });
  }
  return matches;
}

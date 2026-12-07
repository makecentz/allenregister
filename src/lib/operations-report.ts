import type { createClient } from "@/lib/supabase/server";

type PageQuery<T> = (afterId?: string) => PromiseLike<{ data: T[] | null }>;

export async function readReportRows<T extends { id: string }>(query: PageQuery<T>) {
  const rows: T[] = [];
  let afterId: string | undefined;
  while (true) {
    const { data } = await query(afterId);
    if (!data?.length) return rows;
    rows.push(...data);
    afterId = data[data.length - 1].id;
  }
}

export async function loadOverview(supabase: Awaited<ReturnType<typeof createClient>>) {
  const count = { count: "exact", head: true } as const;
  const [
    catalog, published, drafts, confirmed, issued, checkedIn, registrations, orders, donations,
  ] = await Promise.all([
    supabase.from("catalog_items").select("id", count).throwOnError(),
    supabase.from("catalog_items").select("id", count).eq("status", "published").throwOnError(),
    supabase.from("registrations").select("id", count).eq("status", "draft").throwOnError(),
    supabase.from("registrations").select("id", count).eq("status", "confirmed").throwOnError(),
    supabase.from("tickets").select("id", count).in("status", ["issued", "checked_in"]).throwOnError(),
    supabase.from("tickets").select("id", count).eq("status", "checked_in").throwOnError(),
    readReportRows((after) => {
      const query = supabase.from("registrations").select("id,price_cents")
        .eq("status", "confirmed").order("id").limit(500);
      return (after ? query.gt("id", after) : query).throwOnError();
    }),
    readReportRows((after) => {
      const query = supabase.from("orders").select("id,subtotal_cents,order_items(item_type)")
        .eq("status", "paid").order("id").limit(500);
      return (after ? query.gt("id", after) : query).throwOnError();
    }),
    readReportRows((after) => {
      const query = supabase.from("donations").select("id,amount_cents")
        .eq("status", "paid").order("id").limit(500);
      return (after ? query.gt("id", after) : query).throwOnError();
    }),
  ]);

  return {
    catalogCount: catalog.count,
    publishedCount: published.count,
    drafts: drafts.count,
    confirmed: confirmed.count,
    issuedTickets: issued.count,
    checkedInTickets: checkedIn.count,
    registrationRevenue: registrations.reduce((sum, row) => sum + row.price_cents, 0),
    commerceRevenue: orders.reduce((sum, row) => sum + row.subtotal_cents, 0),
    donationRevenue: donations.reduce((sum, row) => sum + row.amount_cents, 0),
    paidMemberships: orders.filter((row) =>
      row.order_items?.some((item) => item.item_type === "membership"),
    ).length,
  };
}

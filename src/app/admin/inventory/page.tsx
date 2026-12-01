import Link from "next/link";
import { redirect } from "next/navigation";
import {
  STOCK_LEVEL_LABELS,
  daysAgo,
  type StockLevel,
  stockLevel,
} from "@/lib/inventory";
import { type Movement, MovementTable } from "@/components/inventory-history";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/staff-access";

export const instant = false;

const shortDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "America/New_York",
});

type Product = {
  id: string;
  title: string;
  status: string;
  audience: string | null;
  inventory_quantity: number | null;
  low_stock_threshold: number;
  metadata: { sku?: string | null } | null;
};

const VIEWS: { key: string; label: string; levels: StockLevel[] }[] = [
  { key: "all", label: "All products", levels: ["ok", "low", "out", "untracked"] },
  { key: "attention", label: "Needs restocking", levels: ["low", "out"] },
  { key: "out", label: "Out of stock", levels: ["out"] },
  { key: "untracked", label: "Not tracked", levels: ["untracked"] },
];

const LEVEL_ORDER: Record<StockLevel, number> = { out: 0, low: 1, ok: 2, untracked: 3 };

export default async function InventoryDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; message?: string; error?: string }>;
}) {
  const { view: viewParam, message, error } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/admin/inventory");
  const access = await requirePagePermission(supabase, claims.claims.sub, [
    "inventory_receive",
    "inventory_adjust",
  ]);
  const canReceive = can(access, "inventory_receive");

  const thirtyDaysAgo = daysAgo(30).toISOString();
  const [{ data: productRows }, { data: movementRows }, { data: salesRows }, { data: shipmentRows }] =
    await Promise.all([
      supabase
        .from("catalog_items")
        .select("id,title,status,audience,inventory_quantity,low_stock_threshold,metadata")
        .eq("item_type", "product")
        .neq("status", "archived")
        .order("title"),
      supabase
        .from("inventory_movements")
        .select("id,catalog_item_id,quantity_change,quantity_after,reason,order_id,note,actor_id,actor_kind,created_at")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(40),
      supabase
        .from("inventory_movements")
        .select("catalog_item_id,quantity_change")
        .eq("reason", "sale")
        .gte("created_at", thirtyDaysAgo)
        .limit(5000),
      supabase
        .from("inventory_shipments")
        .select("id,supplier,reference,received_on,note,inventory_movements(quantity_change)")
        .order("received_on", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

  const products = (productRows ?? []) as Product[];
  const movements = (movementRows ?? []) as Movement[];
  const titleOf = new Map(products.map((product) => [product.id, product.title]));
  const sold30 = new Map<string, number>();
  for (const row of salesRows ?? [])
    sold30.set(row.catalog_item_id, (sold30.get(row.catalog_item_id) ?? 0) - row.quantity_change);

  const missingTitles = [...new Set(movements.map((m) => m.catalog_item_id))].filter((id) => !titleOf.has(id));
  const actorIds = [...new Set(movements.map((m) => m.actor_id).filter((id): id is string => Boolean(id)))];
  const [{ data: archived }, { data: people }] = await Promise.all([
    missingTitles.length
      ? supabase.from("catalog_items").select("id,title").in("id", missingTitles)
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    actorIds.length
      ? supabase.from("profiles").select("id,full_name").in("id", actorIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
  ]);
  for (const row of archived ?? []) titleOf.set(row.id, row.title);
  const nameOf = new Map((people ?? []).map((person) => [person.id, person.full_name]));

  const withLevel = products
    .map((product) => ({
      ...product,
      level: stockLevel(product.inventory_quantity, product.low_stock_threshold),
    }))
    .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.title.localeCompare(b.title));
  const tracked = withLevel.filter((product) => product.level !== "untracked");
  const lowCount = withLevel.filter((product) => product.level === "low").length;
  const outCount = withLevel.filter((product) => product.level === "out").length;
  const unitsOnHand = tracked.reduce((sum, product) => sum + (product.inventory_quantity ?? 0), 0);

  const view = VIEWS.find((option) => option.key === viewParam) ?? VIEWS[0];
  const visible = withLevel.filter((product) => view.levels.includes(product.level));

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>Inventory</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin">
            Staff portal
          </Link>
          {can(access, "products") ? (
            <Link className="admin-home" href="/admin/products">
              Edit products
            </Link>
          ) : null}
          {canReceive ? (
            <Link className="button button-primary" href="/admin/inventory/receive">
              Receive shipment
            </Link>
          ) : null}
        </div>
      </header>
      <p className="admin-page-intro">
        Stock on hand for the physical items in the shop. When a shipment
        arrives, use Receive shipment to add it. Online sales take items off
        automatically when payment goes through, and a refunded order can put
        them back. Products at or below their alert level show as low stock.
      </p>
      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}

      <section className="report-grid">
        <article>
          <span>Products tracked</span>
          <strong>{tracked.length}</strong>
        </article>
        <article>
          <span>Items on hand</span>
          <strong>{unitsOnHand.toLocaleString("en-US")}</strong>
        </article>
        <article>
          <span>Low stock</span>
          <strong>{lowCount}</strong>
        </article>
        <article>
          <span>Out of stock</span>
          <strong>{outCount}</strong>
        </article>
      </section>

      <nav className="inventory-views" aria-label="Filter products">
        {VIEWS.map((option) => (
          <Link
            aria-current={option.key === view.key ? "page" : undefined}
            href={option.key === "all" ? "/admin/inventory" : `/admin/inventory?view=${option.key}`}
            key={option.key}
          >
            {option.label}
          </Link>
        ))}
      </nav>

      <section className="admin-table inventory-table">
        <div className="admin-table-head">
          <span>Product</span>
          <span>On hand</span>
          <span>Alert at</span>
          <span>Status</span>
          <span>Sold, 30 days</span>
          <span />
        </div>
        {visible.length ? (
          visible.map((product) => (
            <div className="admin-table-row" key={product.id}>
              <strong>
                <Link href={`/admin/inventory/${product.id}`}>{product.title}</Link>
                <small className="admin-row-note">
                  {[product.audience, product.metadata?.sku ? `SKU ${product.metadata.sku}` : null, product.status === "draft" ? "Draft" : null]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </strong>
              <span className="inventory-count">{product.inventory_quantity ?? "—"}</span>
              <span>{product.level === "untracked" ? "—" : product.low_stock_threshold}</span>
              <span>
                <i className={`stock-badge stock-${product.level}`}>{STOCK_LEVEL_LABELS[product.level]}</i>
              </span>
              <span>{sold30.get(product.id) ?? 0}</span>
              <Link className="admin-home" href={`/admin/inventory/${product.id}`}>
                History
              </Link>
            </div>
          ))
        ) : (
          <p className="admin-empty">
            {products.length
              ? "No products match this filter."
              : "No shop products yet. Add one under Edit products."}
          </p>
        )}
      </section>

      <section className="report-section">
        <div className="report-heading">
          <h2>Recent shipments</h2>
          {canReceive ? <Link href="/admin/inventory/receive">Receive shipment</Link> : null}
        </div>
        <div className="admin-table inventory-shipment-table">
          <div className="admin-table-head">
            <span>Received</span>
            <span>Supplier</span>
            <span>Reference</span>
            <span>Items</span>
            <span>Note</span>
          </div>
          {shipmentRows?.length ? (
            shipmentRows.map((shipment) => {
              const lines = (shipment.inventory_movements ?? []) as { quantity_change: number }[];
              return (
                <div className="admin-table-row" key={shipment.id}>
                  <strong>{shortDate.format(new Date(`${shipment.received_on}T12:00:00Z`))}</strong>
                  <span>{shipment.supplier ?? "—"}</span>
                  <span>{shipment.reference ?? "—"}</span>
                  <span>
                    {lines.reduce((sum, line) => sum + line.quantity_change, 0)} across {lines.length}{" "}
                    {lines.length === 1 ? "product" : "products"}
                  </span>
                  <span>{shipment.note ?? ""}</span>
                </div>
              );
            })
          ) : (
            <p className="admin-empty">No shipments received yet.</p>
          )}
        </div>
      </section>

      <section className="report-section">
        <div className="report-heading">
          <h2>Stock history</h2>
        </div>
        <MovementTable movements={movements} nameOf={nameOf} showProduct titleOf={titleOf} />
      </section>
    </main>
  );
}

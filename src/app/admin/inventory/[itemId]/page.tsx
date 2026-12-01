import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { adjustStock, updateStockSettings } from "@/app/admin/inventory/actions";
import { type Movement, MovementTable } from "@/components/inventory-history";
import { STOCK_LEVEL_LABELS, daysAgo, stockLevel } from "@/lib/inventory";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/staff-access";

export const instant = false;

export default async function InventoryItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ itemId: string }>;
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const { itemId } = await params;
  const { message, error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(itemId)) notFound();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect(`/login?next=/admin/inventory/${itemId}`);
  const access = await requirePagePermission(supabase, claims.claims.sub, [
    "inventory_receive",
    "inventory_adjust",
  ]);
  const canAdjust = can(access, "inventory_adjust");

  const [{ data: product }, { data: movementRows }] = await Promise.all([
    supabase
      .from("catalog_items")
      .select("id,title,status,audience,price_cents,inventory_quantity,low_stock_threshold,metadata")
      .eq("id", itemId)
      .eq("item_type", "product")
      .maybeSingle(),
    supabase
      .from("inventory_movements")
      .select("id,catalog_item_id,quantity_change,quantity_after,reason,order_id,note,actor_id,actor_kind,created_at")
      .eq("catalog_item_id", itemId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(200),
  ]);
  if (!product) notFound();
  const movements = (movementRows ?? []) as Movement[];
  const actorIds = [...new Set(movements.map((m) => m.actor_id).filter((id): id is string => Boolean(id)))];
  const { data: people } = actorIds.length
    ? await supabase.from("profiles").select("id,full_name").in("id", actorIds)
    : { data: [] as { id: string; full_name: string }[] };
  const nameOf = new Map((people ?? []).map((person) => [person.id, person.full_name]));

  const tracked = product.inventory_quantity !== null;
  const level = stockLevel(product.inventory_quantity, product.low_stock_threshold);
  const sku = (product.metadata as { sku?: string } | null)?.sku;
  const thirtyDaysAgo = daysAgo(30).getTime();
  const sold30 = movements
    .filter((m) => m.reason === "sale" && new Date(m.created_at).getTime() >= thirtyDaysAgo)
    .reduce((sum, m) => sum - m.quantity_change, 0);
  const received = movements
    .filter((m) => m.reason === "shipment_received")
    .reduce((sum, m) => sum + m.quantity_change, 0);

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Inventory</p>
          <h1>{product.title}</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin/inventory">
            ← Inventory
          </Link>
          {can(access, "products") ? (
            <Link className="admin-home" href={`/admin/products/${product.id}`}>
              Edit product
            </Link>
          ) : null}
          {can(access, "inventory_receive") ? (
            <Link className="button button-primary" href={`/admin/inventory/receive?item=${product.id}`}>
              Receive shipment
            </Link>
          ) : null}
        </div>
      </header>
      {message ? <p className="success-message">{message}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}

      <section className="admin-review">
        <dl className="box-office-drawer">
          <div>
            <dt>On hand</dt>
            <dd>{tracked ? product.inventory_quantity : "Not tracked"}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              <i className={`stock-badge stock-${level}`}>{STOCK_LEVEL_LABELS[level]}</i>
            </dd>
          </div>
          <div>
            <dt>Sold, last 30 days</dt>
            <dd>{sold30}</dd>
          </div>
          <div>
            <dt>Received, all time</dt>
            <dd>{received}</dd>
          </div>
        </dl>
        <p className="small-note">
          {[product.audience, sku ? `SKU ${sku}` : null, `$${(product.price_cents / 100).toFixed(2)}`, product.status]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </section>

      {canAdjust ? (
      <div className="inventory-forms">
        {tracked ? (
          <form action={adjustStock} className="admin-form">
            <input name="itemId" type="hidden" value={product.id} />
            <h2>Correct the count</h2>
            <p className="small-note">
              After counting the shelf, or when items are damaged or lost, enter
              how many are actually here now. Use Receive shipment for new stock.
            </p>
            <div className="admin-form-grid">
              <label>
                On the shelf now
                <input
                  defaultValue={product.inventory_quantity ?? 0}
                  inputMode="numeric"
                  min="0"
                  name="newQuantity"
                  required
                  step="1"
                  type="number"
                />
              </label>
              <label>
                Why
                <select defaultValue="count_correction" name="reason">
                  <option value="count_correction">Shelf count was different</option>
                  <option value="damaged_or_lost">Damaged or lost</option>
                </select>
              </label>
            </div>
            <label>
              Note
              <input maxLength={500} minLength={3} name="note" placeholder="e.g. December shelf count" required />
            </label>
            <button className="button button-primary">Save count</button>
          </form>
        ) : null}

        <form action={updateStockSettings} className="admin-form">
          <input name="itemId" type="hidden" value={product.id} />
          <h2>Stock settings</h2>
          <label>
            Show as low stock at or below
            <input
              defaultValue={product.low_stock_threshold}
              inputMode="numeric"
              min="0"
              name="lowStockThreshold"
              required
              step="1"
              type="number"
            />
          </label>
          <label>
            Tracking
            <select defaultValue="" name="tracking">
              <option value="">{tracked ? "Keep tracking stock" : "Keep untracked"}</option>
              {tracked ? (
                <option value="stop">Stop tracking (never sells out)</option>
              ) : (
                <option value="start">Start tracking stock</option>
              )}
            </select>
          </label>
          <button className="button">Save settings</button>
        </form>
      </div>
      ) : null}

      <section className="report-section">
        <div className="report-heading">
          <h2>Stock history</h2>
        </div>
        <MovementTable movements={movements} nameOf={nameOf} />
      </section>
    </main>
  );
}

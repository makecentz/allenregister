import Link from "next/link";
import { redirect } from "next/navigation";
import { receiveShipment } from "@/app/admin/inventory/actions";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export default async function ReceiveShipmentPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; item?: string }>;
}) {
  const { error, item } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login?next=/admin/inventory/receive");
  const { data: role } = await supabase
    .from("staff_roles")
    .select("role")
    .eq("user_id", claims.claims.sub)
    .maybeSingle();
  if (!role) redirect("/admin");

  const { data: products } = await supabase
    .from("catalog_items")
    .select("id,title,status,audience,inventory_quantity,metadata")
    .eq("item_type", "product")
    .neq("status", "archived")
    .order("audience")
    .order("title");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Allens Lane staff portal</p>
          <h1>Receive shipment</h1>
        </div>
        <div>
          <Link className="admin-home" href="/admin/inventory">
            ← Inventory
          </Link>
        </div>
      </header>
      <p className="admin-page-intro">
        Count what came in the box and enter it next to each product. Leave a
        product blank if none arrived. The numbers are added to what is already
        on the shelf. A product that was not being tracked starts tracking with
        the amount you receive.
      </p>
      {error ? <p className="form-error">{error}</p> : null}

      <form action={receiveShipment} className="admin-form inventory-receive-form">
        <div className="admin-form-grid">
          <label>
            Supplier
            <input maxLength={200} name="supplier" placeholder="e.g. Laguna Clay" />
          </label>
          <label>
            Packing slip or invoice number
            <input maxLength={200} name="reference" placeholder="Optional" />
          </label>
          <label>
            Date received
            <input defaultValue={today} max={today} name="receivedOn" type="date" />
          </label>
          <label>
            Note
            <input maxLength={1000} name="note" placeholder="Optional, e.g. one box damaged" />
          </label>
        </div>

        <div className="inventory-receive-lines">
          <div className="inventory-receive-head">
            <span>Product</span>
            <span>On hand now</span>
            <span>Quantity received</span>
            <span>Unit cost (optional)</span>
          </div>
          {products?.length ? (
            products.map((product) => {
              const sku = (product.metadata as { sku?: string } | null)?.sku;
              return (
                <div className="inventory-receive-row" key={product.id}>
                  <input name="itemId" type="hidden" value={product.id} />
                  <strong>
                    {product.title}
                    <small className="admin-row-note">
                      {[product.audience, sku ? `SKU ${sku}` : null].filter(Boolean).join(" · ")}
                    </small>
                  </strong>
                  <span>{product.inventory_quantity ?? "Not tracked"}</span>
                  <label>
                    <span className="sr-only">Quantity of {product.title} received</span>
                    <input
                      autoFocus={product.id === item}
                      inputMode="numeric"
                      min="0"
                      name={`qty_${product.id}`}
                      placeholder="0"
                      step="1"
                      type="number"
                    />
                  </label>
                  <label>
                    <span className="sr-only">Unit cost of {product.title}</span>
                    <input inputMode="decimal" name={`cost_${product.id}`} placeholder="$" />
                  </label>
                </div>
              );
            })
          ) : (
            <p className="admin-empty">
              No shop products yet. <Link href="/admin/products/new">Add a product</Link> first.
            </p>
          )}
        </div>
        <button className="button button-primary">Add to stock</button>
      </form>
    </main>
  );
}

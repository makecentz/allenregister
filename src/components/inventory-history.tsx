import Link from "next/link";
import { MOVEMENT_REASON_LABELS } from "@/lib/inventory";

const dateTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/New_York",
});

export type Movement = {
  id: number;
  catalog_item_id: string;
  quantity_change: number;
  quantity_after: number | null;
  reason: string;
  order_id: string | null;
  note: string | null;
  actor_id: string | null;
  actor_kind: string;
  created_at: string;
};

export function MovementTable({
  movements,
  nameOf,
  titleOf,
  showProduct = false,
}: {
  movements: Movement[];
  nameOf: Map<string, string>;
  titleOf?: Map<string, string>;
  showProduct?: boolean;
}) {
  return (
    <div className="admin-table inventory-history-table">
      <div className="admin-table-head">
        <span>When</span>
        <span>{showProduct ? "Product" : "Change"}</span>
        <span>{showProduct ? "Change" : "On hand after"}</span>
        <span>What happened</span>
        <span>By</span>
      </div>
      {movements.length ? (
        movements.map((movement) => (
          <div className="admin-table-row" key={movement.id}>
            <strong>{dateTime.format(new Date(movement.created_at))}</strong>
            {showProduct ? (
              <span>
                <Link href={`/admin/inventory/${movement.catalog_item_id}`}>
                  {titleOf?.get(movement.catalog_item_id) ?? "Product"}
                </Link>
              </span>
            ) : null}
            <span className={movement.quantity_change < 0 ? "inventory-down" : "inventory-up"}>
              {movement.quantity_change > 0 ? "+" : movement.quantity_change < 0 ? "−" : ""}
              {Math.abs(movement.quantity_change)}
              {showProduct && movement.quantity_after !== null ? (
                <small className="admin-row-note">{movement.quantity_after} on hand after</small>
              ) : null}
            </span>
            {showProduct ? null : <span>{movement.quantity_after ?? "—"}</span>}
            <span>
              {MOVEMENT_REASON_LABELS[movement.reason] ?? movement.reason}
              {movement.note ? <small className="admin-row-note">{movement.note}</small> : null}
              {movement.order_id ? (
                <small className="admin-row-note">Order {movement.order_id.slice(0, 8)}</small>
              ) : null}
            </span>
            <span>
              {movement.actor_id
                ? nameOf.get(movement.actor_id) || "Staff member"
                : movement.actor_kind === "system"
                  ? movement.reason === "sale"
                    ? "Online checkout"
                    : "System"
                  : "Staff member"}
            </span>
          </div>
        ))
      ) : (
        <p className="admin-empty">No stock changes yet.</p>
      )}
    </div>
  );
}

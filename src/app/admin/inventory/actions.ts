"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dollarsToCents, wholeNumber } from "@/lib/inventory";
import type { Permission } from "@/lib/permissions";
import { requireStaffPermission } from "@/lib/staff-access";
import { createAdminClient } from "@/lib/supabase/admin";

function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function go(path: string, key: "message" | "error", value: string): never {
  const join = path.includes("?") ? "&" : "?";
  redirect(`${path}${join}${key}=${encodeURIComponent(value)}`);
}

async function staffClient(next: string, permission: Permission | readonly Permission[]) {
  return requireStaffPermission(permission, next);
}

function refreshInventory(itemId?: string) {
  revalidatePath("/admin/inventory");
  if (itemId) revalidatePath(`/admin/inventory/${itemId}`);
  revalidatePath("/admin/products");
  revalidatePath("/shop");
}

export async function receiveShipment(formData: FormData) {
  const { supabase } = await staffClient("/admin/inventory/receive", "inventory_receive");
  const lines: { item_id: string; quantity: number; unit_cost_cents: number | null }[] = [];
  for (const itemId of formData.getAll("itemId").map(String)) {
    const quantity = wholeNumber(text(formData, `qty_${itemId}`));
    const cost = dollarsToCents(text(formData, `cost_${itemId}`));
    if (Number.isNaN(quantity))
      go("/admin/inventory/receive", "error", "Received quantities must be whole numbers.");
    if (Number.isNaN(cost))
      go("/admin/inventory/receive", "error", "Unit costs must be dollar amounts, like 14.50.");
    if (quantity) lines.push({ item_id: itemId, quantity, unit_cost_cents: cost });
  }
  if (!lines.length)
    go("/admin/inventory/receive", "error", "Enter how many of at least one product arrived.");

  const receivedOn = text(formData, "receivedOn");
  const { error } = await supabase.rpc("receive_inventory_shipment", {
    p_supplier: text(formData, "supplier"),
    p_reference: text(formData, "reference"),
    p_received_on: /^\d{4}-\d{2}-\d{2}$/.test(receivedOn) ? receivedOn : null,
    p_note: text(formData, "note"),
    p_lines: lines,
  });
  if (error) go("/admin/inventory/receive", "error", error.message);
  refreshInventory();
  const units = lines.reduce((sum, line) => sum + line.quantity, 0);
  go(
    "/admin/inventory",
    "message",
    `Shipment received: ${units} ${units === 1 ? "item" : "items"} added to stock.`,
  );
}

export async function adjustStock(formData: FormData) {
  const itemId = text(formData, "itemId");
  const back = `/admin/inventory/${itemId}`;
  const { supabase } = await staffClient(back, "inventory_adjust");
  const quantity = wholeNumber(text(formData, "newQuantity"));
  if (quantity === null || Number.isNaN(quantity))
    go(back, "error", "Enter the number of items on the shelf now.");
  const { error } = await supabase.rpc("adjust_inventory", {
    p_item_id: itemId,
    p_new_quantity: quantity,
    p_reason: text(formData, "reason"),
    p_note: text(formData, "note"),
  });
  if (error) go(back, "error", error.message);
  refreshInventory(itemId);
  go(back, "message", `Stock on hand is now ${quantity}.`);
}

export async function updateStockSettings(formData: FormData) {
  const itemId = text(formData, "itemId");
  const back = `/admin/inventory/${itemId}`;
  const { userId } = await staffClient(back, "inventory_adjust");
  const threshold = wholeNumber(text(formData, "lowStockThreshold"));
  if (threshold === null || Number.isNaN(threshold) || threshold > 100000)
    go(back, "error", "The low-stock alert must be a whole number.");
  const update: { low_stock_threshold: number; inventory_quantity?: number | null } = {
    low_stock_threshold: threshold,
  };
  const tracking = text(formData, "tracking");
  if (tracking === "start") update.inventory_quantity = 0;
  if (tracking === "stop") update.inventory_quantity = null;
  // Product edits need the Shop products permission in the database, so this
  // stock setting is saved by the server for the permitted staff member.
  const { error } = await createAdminClient(userId)
    .from("catalog_items")
    .update(update)
    .eq("id", itemId)
    .eq("item_type", "product");
  if (error) go(back, "error", error.message);
  refreshInventory(itemId);
  go(
    back,
    "message",
    tracking === "start"
      ? "Stock tracking is on. Receive a shipment or enter a shelf count to set the number on hand."
      : tracking === "stop"
        ? "Stock tracking is off. This product will never show as sold out."
        : "Low-stock alert saved.",
  );
}

export async function restockOrder(formData: FormData) {
  const orderId = text(formData, "orderId");
  const { supabase } = await staffClient("/admin/orders", ["refunds", "inventory_adjust"]);
  const { data, error } = await supabase.rpc("restock_refunded_order", {
    p_order_id: orderId,
  });
  if (error) go("/admin/orders", "error", error.message);
  refreshInventory();
  revalidatePath("/admin/orders");
  go(
    "/admin/orders",
    "message",
    data ? `${data} ${data === 1 ? "item" : "items"} returned to stock.` : "Nothing on this order is stock-tracked.",
  );
}

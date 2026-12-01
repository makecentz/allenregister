export const MOVEMENT_REASON_LABELS: Record<string, string> = {
  initial_count: "Starting count",
  shipment_received: "Shipment received",
  sale: "Sold",
  refund_restock: "Refund, back in stock",
  count_correction: "Shelf count correction",
  damaged_or_lost: "Damaged or lost",
  product_edit: "Product edit",
  tracking_stopped: "Tracking turned off",
};

export type StockLevel = "untracked" | "out" | "low" | "ok";

export function stockLevel(quantity: number | null, threshold: number): StockLevel {
  if (quantity === null) return "untracked";
  if (quantity <= 0) return "out";
  if (quantity <= threshold) return "low";
  return "ok";
}

export const STOCK_LEVEL_LABELS: Record<StockLevel, string> = {
  untracked: "Not tracked",
  out: "Out of stock",
  low: "Low stock",
  ok: "In stock",
};

/** Parses a whole number from a form field; blank is null, anything invalid is NaN. */
export function wholeNumber(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
}

/** Parses a dollar amount into cents; blank is null, anything invalid is NaN. */
export function dollarsToCents(value: string) {
  const trimmed = value.replace(/[$,\s]/g, "");
  if (!trimmed) return null;
  const amount = Number(trimmed);
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) : NaN;
}

/** The moment `days` days before now, for "last 30 days" figures. */
export function daysAgo(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

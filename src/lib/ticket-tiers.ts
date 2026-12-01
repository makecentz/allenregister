/**
 * Ticket tiers for events: the shape the admin tier editor sends, how it is
 * parsed and validated, and how a save is turned into inserts, updates and
 * retirements without touching tiers that already have tickets sold.
 *
 * `capacity` on ticket_types is the number of seats *left*: checkout, box
 * office and exchanges count it down and refunds count it back up.
 */

export type TierInput = {
  /** ticket_types.id for an existing tier, absent for a new one. */
  id?: string;
  name: string;
  /** Price in dollars, as typed (e.g. "20" or "12.50"). */
  price: string;
  /** Seats left, as typed. Blank means no limit. */
  capacity: string;
  description: string;
  /** Seats left when the form was loaded, so a save can apply only the change. */
  loadedCapacity?: number | null;
};

export type ParsedTier = {
  id?: string;
  name: string;
  description: string | null;
  price_cents: number;
  capacity: number | null;
  loadedCapacity?: number | null;
  sort_order: number;
};

export type ExistingTier = { id: string; capacity: number | null; hasTickets: boolean };

export const TIER_PRESETS: { name: string; price: string; description: string }[] = [
  { name: "General admission", price: "20", description: "" },
  { name: "Member", price: "15", description: "For Allens Lane members" },
  { name: "Student", price: "10", description: "With a valid student ID" },
  { name: "Senior (65+)", price: "15", description: "" },
  { name: "Child (12 & under)", price: "5", description: "" },
  { name: "Free admission", price: "0", description: "" },
];

export const MAX_TIERS = 20;

function moneyToCents(value: string): number | null {
  const cleaned = value.replace(/[$,\s]/g, "");
  if (cleaned === "") return null;
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

/** Per-row problems, keyed by row index, for the editor and the server. */
export function tierErrors(rows: TierInput[]): Record<number, string[]> {
  const errors: Record<number, string[]> = {};
  const seen = new Map<string, number>();
  rows.forEach((row, index) => {
    const problems: string[] = [];
    const name = row.name.trim();
    if (!name) problems.push("Give this tier a name.");
    else if (name.length > 80) problems.push("Keep the name under 80 characters.");
    else {
      const key = name.toLowerCase();
      if (seen.has(key)) problems.push("Another tier already has this name.");
      else seen.set(key, index);
    }
    if (moneyToCents(row.price) === null) problems.push("Enter a price, like 20 or 12.50 (0 for free).");
    else if ((moneyToCents(row.price) ?? 0) > 1_000_000) problems.push("That price looks too high.");
    const capacity = row.capacity.trim();
    if (capacity && (!/^\d+$/.test(capacity) || (Number(capacity) < 1 && !row.id)))
      problems.push(row.id ? "Seats left must be a whole number, or blank for no limit." : "Ticket limit must be a whole number above 0, or blank for no limit.");
    if (row.description.length > 200) problems.push("Keep the note under 200 characters.");
    if (problems.length) errors[index] = problems;
  });
  return errors;
}

/**
 * Reads the `ticketTiers` form field. The editor sends JSON; older forms sent
 * "Name | price | capacity" lines, which are still accepted.
 * Returns null when nothing usable was sent or any row is invalid.
 */
export function parseTierField(raw: string): ParsedTier[] | null {
  let rows: TierInput[];
  const trimmed = raw.trim();
  if (trimmed.startsWith("[")) {
    try {
      const data = JSON.parse(trimmed) as unknown;
      if (!Array.isArray(data)) return null;
      rows = data.map((row) => {
        const value = (row ?? {}) as Record<string, unknown>;
        const loaded = value.loadedCapacity;
        return {
          id: typeof value.id === "string" && value.id ? value.id : undefined,
          name: String(value.name ?? ""),
          price: String(value.price ?? ""),
          capacity: value.capacity === null || value.capacity === undefined ? "" : String(value.capacity),
          description: String(value.description ?? ""),
          loadedCapacity: typeof loaded === "number" ? loaded : null,
        };
      });
    } catch {
      return null;
    }
  } else {
    rows = trimmed
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => {
        const [name = "", price = "", capacity = ""] = line.split("|").map((value) => value.trim());
        return { name, price: price || "0", capacity, description: "" };
      });
  }
  if (!rows.length || rows.length > MAX_TIERS) return null;
  if (Object.keys(tierErrors(rows)).length) return null;
  return rows.map((row, index) => ({
    id: row.id,
    name: row.name.trim(),
    description: row.description.trim() || null,
    price_cents: moneyToCents(row.price) ?? 0,
    capacity: row.capacity.trim() ? Number(row.capacity.trim()) : null,
    loadedCapacity: row.loadedCapacity,
    sort_order: index,
  }));
}

/**
 * Seats left to store for an existing tier. Applies only the change the staff
 * member made, so tickets sold while the form was open are not given back.
 */
export function nextCapacity(submitted: number | null, loaded: number | null | undefined, current: number | null): number | null {
  if (submitted === null) return null;
  if (loaded === null || loaded === undefined || current === null) return submitted;
  if (submitted === loaded) return current;
  return Math.max(0, current + (submitted - loaded));
}

export type TierPlan = {
  inserts: Omit<ParsedTier, "id" | "loadedCapacity">[];
  updates: (Omit<ParsedTier, "loadedCapacity"> & { id: string })[];
  /** Removed tiers with no tickets: safe to delete. */
  deletes: string[];
  /** Removed tiers that have tickets: hidden from sale, kept for history. */
  retires: string[];
};

/** Works out what a save does to the tiers already stored for the session. */
export function planTierSync(submitted: ParsedTier[], existing: ExistingTier[]): TierPlan {
  const byId = new Map(existing.map((tier) => [tier.id, tier]));
  const kept = new Set<string>();
  const plan: TierPlan = { inserts: [], updates: [], deletes: [], retires: [] };
  for (const tier of submitted) {
    const match = tier.id ? byId.get(tier.id) : undefined;
    const { id: _id, loadedCapacity, ...fields } = tier;
    void _id;
    if (match && !kept.has(match.id)) {
      kept.add(match.id);
      plan.updates.push({ ...fields, id: match.id, capacity: nextCapacity(tier.capacity, loadedCapacity, match.capacity) });
    } else {
      plan.inserts.push({ ...fields, capacity: fields.capacity === 0 ? null : fields.capacity });
    }
  }
  for (const tier of existing) {
    if (kept.has(tier.id)) continue;
    if (tier.hasTickets) plan.retires.push(tier.id);
    else plan.deletes.push(tier.id);
  }
  return plan;
}

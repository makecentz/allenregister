import { describe, expect, it } from "vitest";
import { nextCapacity, parseTierField, planTierSync, tierErrors } from "@/lib/ticket-tiers";

const row = (patch: Record<string, unknown> = {}) => ({ name: "General admission", price: "20", capacity: "", description: "", ...patch });

describe("parseTierField", () => {
  it("reads the editor's JSON rows in order", () => {
    const tiers = parseTierField(JSON.stringify([row({ id: "a", capacity: "40", loadedCapacity: 40 }), row({ name: "Student", price: "$12.50", description: " With ID " })]));
    expect(tiers).toEqual([
      { id: "a", name: "General admission", description: null, price_cents: 2000, capacity: 40, loadedCapacity: 40, sort_order: 0 },
      { id: undefined, name: "Student", description: "With ID", price_cents: 1250, capacity: null, loadedCapacity: null, sort_order: 1 },
    ]);
  });

  it("still accepts the old one-per-line format", () => {
    expect(parseTierField("General | 20 | 100\nChild | 5 |")).toMatchObject([
      { name: "General", price_cents: 2000, capacity: 100 },
      { name: "Child", price_cents: 500, capacity: null },
    ]);
  });

  it("rejects bad rows, duplicates and empty lists", () => {
    expect(parseTierField("[]")).toBeNull();
    expect(parseTierField("[not json")).toBeNull();
    expect(parseTierField(JSON.stringify([row({ price: "abc" })]))).toBeNull();
    expect(parseTierField(JSON.stringify([row(), row({ name: "general admission" })]))).toBeNull();
    expect(parseTierField(JSON.stringify([row({ capacity: "0" })]))).toBeNull();
  });

  it("allows zero seats left on a tier that already exists", () => {
    expect(parseTierField(JSON.stringify([row({ id: "a", capacity: "0", loadedCapacity: 0 })]))?.[0].capacity).toBe(0);
  });
});

describe("tierErrors", () => {
  it("explains each problem on the row it belongs to", () => {
    const errors = tierErrors([row(), row({ name: "", price: "" }), row({ name: "Kids", capacity: "2.5" })]);
    expect(Object.keys(errors)).toEqual(["1", "2"]);
    expect(errors[1]).toHaveLength(2);
  });
});

describe("nextCapacity", () => {
  it("keeps sales made while the form was open", () => {
    expect(nextCapacity(50, 50, 47)).toBe(47);
    expect(nextCapacity(60, 50, 47)).toBe(57);
    expect(nextCapacity(5, 50, 3)).toBe(0);
    expect(nextCapacity(null, 50, 47)).toBeNull();
    expect(nextCapacity(30, null, null)).toBe(30);
  });
});

describe("planTierSync", () => {
  it("updates kept tiers, inserts new ones and protects sold tiers", () => {
    const submitted = parseTierField(JSON.stringify([row({ id: "keep", name: "GA", price: "25", capacity: "10", loadedCapacity: 10 }), row({ name: "Student", price: "10" })]))!;
    const plan = planTierSync(submitted, [
      { id: "keep", capacity: 8, hasTickets: true },
      { id: "sold", capacity: 4, hasTickets: true },
      { id: "unsold", capacity: null, hasTickets: false },
    ]);
    expect(plan.updates).toEqual([{ id: "keep", name: "GA", description: null, price_cents: 2500, capacity: 8, sort_order: 0 }]);
    expect(plan.inserts).toEqual([{ name: "Student", description: null, price_cents: 1000, capacity: null, sort_order: 1 }]);
    expect(plan.retires).toEqual(["sold"]);
    expect(plan.deletes).toEqual(["unsold"]);
  });

  it("treats an unknown id as a new tier", () => {
    const plan = planTierSync(parseTierField(JSON.stringify([row({ id: "elsewhere" })]))!, []);
    expect(plan.inserts).toHaveLength(1);
    expect(plan.updates).toHaveLength(0);
  });
});

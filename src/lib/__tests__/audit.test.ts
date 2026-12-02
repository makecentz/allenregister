import { describe, expect, it } from "vitest";
import { auditAreaLabel, auditSummary, humanizeField } from "@/lib/audit";

describe("audit log wording", () => {
  it("names areas in plain words", () => {
    expect(auditAreaLabel("promo_codes")).toBe("Promo codes");
    expect(auditAreaLabel("some_new_table")).toBe("some new table");
    expect(humanizeField("price_cents")).toBe("price");
    expect(humanizeField("catalog_item_id")).toBe("catalog item");
  });

  it("describes an edit as before and after, with money formatted", () => {
    const summary = auditSummary("update", {
      price_cents: [30000, 32000],
      status: ["draft", "published"],
      is_active: [true, false],
    });
    expect(summary.headline).toBe("Updated");
    expect(summary.details).toEqual([
      "price: $300.00 → $320.00",
      "status: draft → published",
      "is active: yes → no",
    ]);
  });

  it("names the record that was created or deleted", () => {
    expect(
      auditSummary("insert", { code: "SPRING25", status: "active" }),
    ).toEqual({ headline: "Created “SPRING25”", details: ["status: active"] });
    expect(auditSummary("delete", { role: "staff" }).headline).toBe("Deleted");
  });

  it("shortens long values", () => {
    const summary = auditSummary("update", { description: ["", "x".repeat(200)] });
    expect(summary.details[0]).toMatch(/^description: empty → x{77}…$/);
  });
});

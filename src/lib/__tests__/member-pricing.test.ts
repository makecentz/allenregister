import { describe, expect, it } from "vitest";
import { memberPriceOffer } from "@/lib/member-pricing";

const clay = { item_type: "class", price_cents: 15000, metadata: { member_price_cents: 14300 } };
const plan = (audience: string, expires_at = "2099-01-01T00:00:00Z") => ({ status: "active", expires_at, catalog_items: { audience } });

describe("member price offer", () => {
  it("covers the household, or only the account holder on an individual plan", () => {
    expect(memberPriceOffer(clay, [plan("Family")])).toEqual({ priceCents: 14300, covers: "household" });
    expect(memberPriceOffer(clay, [plan("Individual")])?.covers).toBe("account holder");
    expect(memberPriceOffer(clay, [plan("Individual"), plan("Household")])?.covers).toBe("household");
  });
  it("is only for current members, classes and real discounts", () => {
    expect(memberPriceOffer(clay, [])).toBeNull();
    expect(memberPriceOffer(clay, [plan("Family", "2020-01-01T00:00:00Z")])).toBeNull();
    expect(memberPriceOffer({ ...clay, item_type: "camp" }, [plan("Family")])).toBeNull();
    expect(memberPriceOffer({ ...clay, metadata: { member_price_cents: 0 } }, [plan("Family")])).toBeNull();
  });
});

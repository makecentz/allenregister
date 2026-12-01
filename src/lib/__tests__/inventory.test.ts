import { describe, expect, it } from "vitest";
import { dollarsToCents, stockLevel, wholeNumber } from "@/lib/inventory";

describe("stockLevel", () => {
  it("treats a null quantity as not tracked", () => {
    expect(stockLevel(null, 5)).toBe("untracked");
  });
  it("flags zero as out of stock", () => {
    expect(stockLevel(0, 5)).toBe("out");
  });
  it("flags quantities at or below the alert level as low", () => {
    expect(stockLevel(5, 5)).toBe("low");
    expect(stockLevel(1, 5)).toBe("low");
  });
  it("is in stock above the alert level", () => {
    expect(stockLevel(6, 5)).toBe("ok");
  });
});

describe("form parsing", () => {
  it("reads whole numbers and leaves blanks empty", () => {
    expect(wholeNumber(" 12 ")).toBe(12);
    expect(wholeNumber("")).toBeNull();
    expect(wholeNumber("1.5")).toBeNaN();
    expect(wholeNumber("-3")).toBeNaN();
  });
  it("reads dollar amounts as cents", () => {
    expect(dollarsToCents("$14.50")).toBe(1450);
    expect(dollarsToCents("")).toBeNull();
    expect(dollarsToCents("abc")).toBeNaN();
    expect(dollarsToCents("-1")).toBeNaN();
  });
});

import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-next";

describe("safeNextPath", () => {
  it("keeps same-site paths", () => {
    expect(safeNextPath("/classes?x=1")).toBe("/classes?x=1");
  });
  it("falls back for missing, external, or protocol-relative values", () => {
    expect(safeNextPath(undefined)).toBe("/account");
    expect(safeNextPath("https://evil.example")).toBe("/account");
    expect(safeNextPath("//evil.example")).toBe("/account");
  });
});

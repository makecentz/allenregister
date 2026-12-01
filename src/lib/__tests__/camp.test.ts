import { describe, expect, it } from "vitest";
import {
  EMPTY_CAMPER_DETAILS,
  aftercarePriceCents,
  ageOn,
  camperDetailsProblem,
  camperDetailsToRow,
  formatDateRange,
} from "@/lib/camp";

const complete = {
  ...EMPTY_CAMPER_DETAILS,
  guardianName: "Pat Rivera",
  guardianPhone: "215-555-0101",
  emergencyName: "Lee Rivera",
  emergencyPhone: "(215) 555-0199",
};

describe("camperDetailsProblem", () => {
  it("accepts a complete form", () => {
    expect(camperDetailsProblem(complete)).toBeNull();
  });
  it("requires guardian and emergency contacts", () => {
    expect(camperDetailsProblem({ ...complete, guardianPhone: "" })).toMatch(/guardian/);
    expect(camperDetailsProblem({ ...complete, emergencyName: " " })).toMatch(/emergency/);
  });
  it("requires phone numbers with an area code", () => {
    expect(camperDetailsProblem({ ...complete, emergencyPhone: "555-0199" })).toMatch(/area code/);
  });
  it("wants an emergency contact other than the guardian", () => {
    expect(
      camperDetailsProblem({ ...complete, emergencyName: "pat rivera", emergencyPhone: "2155550101" }),
    ).toMatch(/other than/);
  });
  it("limits long answers", () => {
    expect(camperDetailsProblem({ ...complete, allergies: "x".repeat(2001) })).toMatch(/Allergies/);
  });
});

describe("camperDetailsToRow", () => {
  it("stores blank optional answers as null", () => {
    const row = camperDetailsToRow({ ...complete, allergies: "  ", medications: "Inhaler" });
    expect(row.allergies).toBeNull();
    expect(row.medications).toBe("Inhaler");
    expect(row.guardian_phone).toBe("215-555-0101");
  });
});

describe("camp helpers", () => {
  it("reads the aftercare fee from camp metadata", () => {
    expect(aftercarePriceCents({ aftercare_price_cents: 7500 })).toBe(7500);
    expect(aftercarePriceCents({ aftercare_price_cents: 0 })).toBe(0);
    expect(aftercarePriceCents(null)).toBe(0);
  });
  it("works out a camper's age on the first day of camp", () => {
    expect(ageOn("2018-06-20", "2026-06-15")).toBe(7);
    expect(ageOn("2018-06-15", "2026-06-15")).toBe(8);
    expect(ageOn(null, "2026-06-15")).toBeNull();
  });
  it("formats camp week dates", () => {
    expect(formatDateRange("2026-06-15", "2026-06-19")).toBe("Jun 15 – Jun 19");
    expect(formatDateRange(null, null)).toBe("");
  });
});
